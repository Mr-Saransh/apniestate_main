import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withAuth } from '@/middleware/auth.middleware';
import { getIstDayWindow, syncProjectFinancialSnapshots } from '@/modules/budgets/budgets.service';

export const POST = withAuth(async (request: Request, user: any) => {
  try {

    const body = await request.json();
    const { action, payload } = body;
    const owner = ["ADMIN","BUILDER"].includes(user.role);
    const financePrivileged = ["ADMIN","BUILDER","ACCOUNTANT"].includes(user.role);
    const operations = ["PROJECT_MANAGER","INVENTORY_MANAGER"].includes(user.role);
    const field = ["SITE_SUPERVISOR","PROJECT_MANAGER"].includes(user.role);
    const isAdminOnlyMutation = ["UPDATE_MATERIAL_ENTRY", "DELETE_MATERIAL_ENTRY"].includes(action);
    const allowed = !isAdminOnlyMutation && (
      (field && ["CREATE_REQUEST","CONSUME_MATERIAL","DIRECT_MATERIAL_ENTRY","RECEIVE_GOODS","CREATE_VENDOR"].includes(action))
      || (operations && !["UPDATE_REQUEST_STATUS","UPDATE_PO_STATUS","CREATE_PO"].includes(action))
      || (user.role === "ACCOUNTANT" && ["CREATE_VENDOR","CREATE_QUOTATION","DIRECT_MATERIAL_ENTRY"].includes(action))
    );
    if (!owner && action === "MODIFY_REQUEST" && (payload.status || payload.approvedQuantity != null))
      return NextResponse.json({ success: false, error: "Approval requires a builder" }, { status: 403 });
    if (!owner && !allowed) return NextResponse.json({ success: false, error: "Insufficient permissions" }, { status: 403 });

    if (action === 'CREATE_REQUEST') {
      const { projectId, materialName, quantity, urgency } = payload;
      // Get the first site for the project (simplified)
      let site = await prisma.site.findFirst({ where: { project_id: projectId } });
      if (!site) {
        site = await prisma.site.create({
          data: {
            project_id: projectId,
            company_id: user.company_id,
            name: "Main Site",
            location: "Main Location",
            status: "IN_PROGRESS"
          }
        });
      }

      // Find or create material
      let material = await prisma.material.findFirst({ where: { name: materialName } });
      if (!material) {
        material = await prisma.material.create({
          data: { name: materialName, unit: payload.unit || 'pcs', company_id: user.company_id }
        });
      }

      const req = await prisma.materialRequest.create({
        data: {
          site_id: site.id,
          material_id: material.id,
          quantity: Number(quantity),
          status: 'PENDING_APPROVAL',
          requested_by: user.sub,
          notes: payload.varianceReason ? `[Cost Intelligence Variance: ${payload.varianceReason}] ${payload.notes || ''}`.trim() : (payload.notes || undefined)
        }
      });
      return NextResponse.json({ success: true, request: req });
    }

    if (action === 'UPDATE_REQUEST_STATUS') {
      const { requestId, status, approvedQuantity, notes } = payload;
      const existingReq = await prisma.materialRequest.findUnique({ where: { id: requestId } });
      if (!existingReq) return NextResponse.json({ error: 'Request not found' }, { status: 404 });
      if (['ORDERED', 'COMPLETED'].includes(existingReq.status)) {
        return NextResponse.json({
          error: `Requirement has already been converted into an order (Status: ${existingReq.status}) and is locked against modifications.`
        }, { status: 400 });
      }

      const dataToUpdate: any = { status };
      if (status === 'APPROVED') {
        dataToUpdate.approved_by = user.sub;
        if (approvedQuantity !== undefined) dataToUpdate.approved_quantity = Number(approvedQuantity);
      }
      if (notes) dataToUpdate.notes = notes;

      const req = await prisma.materialRequest.update({
        where: { id: requestId },
        data: dataToUpdate
      });
      return NextResponse.json({ success: true, request: req });
    }

    if (action === 'MODIFY_REQUEST') {
      const { requestId, quantity, approvedQuantity, status, notes } = payload;
      const existingReq = await prisma.materialRequest.findUnique({ where: { id: requestId } });
      if (!existingReq) return NextResponse.json({ error: 'Request not found' }, { status: 404 });
      if (['ORDERED', 'COMPLETED'].includes(existingReq.status)) {
        return NextResponse.json({
          error: `Requirement has already been converted into an order (Status: ${existingReq.status}) and is locked against modifications.`
        }, { status: 400 });
      }

      const dataToUpdate: any = {};
      if (quantity !== undefined) dataToUpdate.quantity = Number(quantity);
      if (approvedQuantity !== undefined) dataToUpdate.approved_quantity = Number(approvedQuantity);
      if (status) {
        dataToUpdate.status = status;
        if (status === 'APPROVED') dataToUpdate.approved_by = user.sub;
      }
      if (notes !== undefined) dataToUpdate.notes = notes;

      const req = await prisma.materialRequest.update({
        where: { id: requestId },
        data: dataToUpdate
      });
      return NextResponse.json({ success: true, request: req });
    }

    if (action === 'CREATE_BOQ_ITEM') {
      const { projectId, items, categoryName = 'General' } = payload;
      let boq = await prisma.bOQ.findFirst({ 
        where: { project_id: projectId },
        orderBy: { version: 'desc' }
      });
      if (!boq) {
        boq = await prisma.bOQ.create({ data: { project_id: projectId, created_by: user.sub } });
      }
      
      const boqItemsData = [];
      for (const item of items) {
        const parsedRate = Number(item.rate) || 0;
        const parsedQty = Number(item.planned) || 0;
        if (parsedQty <= 0 || !item.name) continue;

        // Skip non-material noise rows (headers, totals, notes)
        const desc = String(item.name).trim().toLowerCase();
        if (/^(sub[\s-]?total|grand[\s-]?total|total[\s:]|net[\s-]?total|summary|total\b)/i.test(desc)) continue;
        if (/^(page\s+\d+|printed\s+on|date\s*:|tender\s+no)/i.test(desc)) continue;
        if (/^(note[s]?\s*:|important\s*:|general\s+notes?|specifications?\s*:|terms\s*(&|and)\s*conditions)/i.test(desc)) continue;
        if (/^([0-9]+(\.[0-9]+)*[.:)]?|[a-z]\.|\([a-z0-9]\)|[ivx]+\.|\s*[-*•#]\s*)$/i.test(desc) || /^\d+$/.test(desc)) continue;

        const catName = item.category || categoryName || 'General';
        
        let category = await prisma.bOQCategory.findFirst({
          where: { boq_id: boq.id, name: catName }
        });
        if (!category) {
          category = await prisma.bOQCategory.create({
            data: { boq_id: boq.id, name: catName }
          });
        }

        boqItemsData.push({
          category_id: category.id,
          description: item.name.trim(),
          unit: item.unit || 'nos',
          quantity: parsedQty,
          material_rate: parsedRate,
          total_rate: parsedRate,
          total_amount: (item.amount !== undefined && item.amount !== null && !isNaN(Number(item.amount))) 
            ? Number(item.amount) 
            : parsedRate * parsedQty,
          remarks: item.remarks || null,
          code: item.code || null
        });
      }
      
      if (boqItemsData.length > 0) {
        for (const itm of boqItemsData) {
          await prisma.bOQItem.create({ data: itm });
        }
      }
      return NextResponse.json({ success: true, count: boqItemsData.length });
    }

    if (action === 'SAVE_BOQ_TABLES') {
      const { projectId, categories, replaceAll = false } = payload;
      let boq = await prisma.bOQ.findFirst({ 
        where: { project_id: projectId },
        orderBy: { version: 'desc' }
      });
      if (!boq) {
        boq = await prisma.bOQ.create({ data: { project_id: projectId, created_by: user.sub } });
      }

      if (replaceAll) {
        // Remove existing categories and items for clean overwrite
        await prisma.bOQCategory.deleteMany({
          where: { boq_id: boq.id }
        });
      }

      let totalCost = 0;
      let totalCreated = 0;

      for (const cat of categories) {
        if (!cat.name) continue;
        let category = await prisma.bOQCategory.findFirst({
          where: { boq_id: boq.id, name: cat.name }
        });
        if (!category) {
          category = await prisma.bOQCategory.create({
            data: { boq_id: boq.id, name: cat.name }
          });
        }

        for (const item of (cat.items || [])) {
          const parsedRate = Number(item.rate) || 0;
          const parsedQty = Number(item.planned || item.quantity) || 0;
          if (!item.name || parsedQty <= 0) continue;

          // Reject non-material summary/header rows
          const desc = String(item.name).trim().toLowerCase();
          if (/^(sub[\s-]?total|grand[\s-]?total|total[\s:]|net[\s-]?total|summary|total\b)/i.test(desc)) continue;
          if (/^(page\s+\d+|printed\s+on|date\s*:|tender\s+no)/i.test(desc)) continue;
          if (/^(note[s]?\s*:|important\s*:|general\s+notes?|specifications?\s*:|terms\s*(&|and)\s*conditions)/i.test(desc)) continue;
          if (/^([0-9]+(\.[0-9]+)*[.:)]?|[a-z]\.|\([a-z0-9]\)|[ivx]+\.|\s*[-*•#]\s*)$/i.test(desc) || /^\d+$/.test(desc)) continue;

          const itemTotal = (item.amount !== undefined && item.amount !== null && !isNaN(Number(item.amount)))
            ? Number(item.amount)
            : parsedRate * parsedQty;

          totalCost += itemTotal;

          await prisma.bOQItem.create({
            data: {
              category_id: category.id,
              description: item.name.trim() || 'Unnamed Material',
              unit: item.unit || 'nos',
              quantity: parsedQty,
              material_rate: parsedRate,
              total_rate: parsedRate,
              total_amount: itemTotal,
              remarks: item.remarks || null,
              code: item.code || null
            }
          });
          totalCreated++;
        }
      }

      // Update total estimated cost on BOQ
      await prisma.bOQ.update({
        where: { id: boq.id },
        data: { total_estimated_cost: totalCost }
      });

      return NextResponse.json({ success: true, count: totalCreated, totalCost });
    }

    if (action === 'UPDATE_BOQ_ITEM') {
      const { itemId, name, planned, unit, rate, amount, remarks, code } = payload;
      const parsedRate = Number(rate) || 0;
      const parsedQty = Number(planned) || 0;
      const parsedAmount = (amount !== undefined && amount !== null && !isNaN(Number(amount)))
        ? Number(amount)
        : parsedRate * parsedQty;

      const updated = await prisma.bOQItem.update({
        where: { id: itemId },
        data: {
          description: name !== undefined ? name : undefined,
          quantity: planned !== undefined ? parsedQty : undefined,
          unit: unit !== undefined ? unit : undefined,
          material_rate: rate !== undefined ? parsedRate : undefined,
          total_rate: rate !== undefined ? parsedRate : undefined,
          total_amount: amount !== undefined || (rate !== undefined && planned !== undefined) ? parsedAmount : undefined,
          remarks: remarks !== undefined ? remarks : undefined,
          code: code !== undefined ? code : undefined
        }
      });
      return NextResponse.json({ success: true, item: updated });
    }

    if (action === 'DELETE_BOQ_ITEM') {
      const { itemId } = payload;
      await prisma.bOQItem.delete({
        where: { id: itemId }
      });
      return NextResponse.json({ success: true });
    }

    if (action === 'CREATE_BOQ_CATEGORY') {
      const { projectId, name } = payload;
      if (!name || !name.trim()) {
        return NextResponse.json({ error: 'Category name is required' }, { status: 400 });
      }
      let boq = await prisma.bOQ.findFirst({ 
        where: { project_id: projectId },
        orderBy: { version: 'desc' }
      });
      if (!boq) {
        boq = await prisma.bOQ.create({ data: { project_id: projectId, created_by: user.sub } });
      }
      const trimmedName = name.trim();
      const existing = await prisma.bOQCategory.findFirst({
        where: { boq_id: boq.id, name: trimmedName }
      });
      if (existing) {
        return NextResponse.json({ success: true, category: existing });
      }
      const category = await prisma.bOQCategory.create({
        data: {
          boq_id: boq.id,
          name: trimmedName
        }
      });
      return NextResponse.json({ success: true, category });
    }

    if (action === 'UPDATE_BOQ_CATEGORY') {
      const { categoryId, name } = payload;
      if (!name || !name.trim()) {
        return NextResponse.json({ error: 'Category name is required' }, { status: 400 });
      }
      const category = await prisma.bOQCategory.update({
        where: { id: categoryId },
        data: { name: name.trim() }
      });
      return NextResponse.json({ success: true, category });
    }

    if (action === 'DELETE_BOQ_CATEGORY') {
      const { categoryId, name, projectId } = payload;
      if (categoryId) {
        const cat = await prisma.bOQCategory.findUnique({ where: { id: categoryId } });
        if (cat) {
          await prisma.bOQCategory.delete({
            where: { id: categoryId }
          });
          return NextResponse.json({ success: true });
        }
      }
      if (name && projectId) {
        const boq = await prisma.bOQ.findFirst({ where: { project_id: projectId }, orderBy: { version: 'desc' } });
        if (boq) {
          await prisma.bOQCategory.deleteMany({
            where: { boq_id: boq.id, name }
          });
        }
      }
      return NextResponse.json({ success: true });
    }

    if (action === 'CREATE_VENDOR') {
      const { name, category, phone } = payload;
      const vendor = await prisma.vendor.create({
        data: {
          company_id: user.company_id,
          name,
          category,
          phone
        }
      });
      return NextResponse.json({ success: true, vendor });
    }

    if (action === 'CREATE_QUOTATION') {
      const { projectId, vendorId, deliveryTime, items } = payload;
      let rfq = await prisma.rFQ.findFirst({ where: { project_id: projectId } });
      if (!rfq) {
        rfq = await prisma.rFQ.create({
          data: { project_id: projectId, company_id: user.company_id, status: 'PUBLISHED', created_by: user.sub }
        });
      }

      let totalAmount = 0;
      const quotationItemsData = [];
      for (const item of items) {
        if (!item.materialName) continue;
        let material = await prisma.material.findFirst({ where: { name: item.materialName } });
        if (!material) {
          material = await prisma.material.create({
            data: { name: item.materialName, unit: item.unit || 'pcs', company_id: user.company_id }
          });
        }
        const parsedQty = Number(item.quantity) || 1;
        const parsedRate = Number(item.rate) || 0;
        const total = parsedQty * parsedRate;
        totalAmount += total;
        quotationItemsData.push({
          material_id: material.id,
          quantity: parsedQty,
          rate: parsedRate,
          total: total
        });
      }

      if (quotationItemsData.length === 0) {
        return NextResponse.json({ error: 'No valid items provided' }, { status: 400 });
      }

      const quotation = await prisma.quotation.create({
        data: {
          rfq_id: rfq.id,
          vendor_id: vendorId,
          total_amount: totalAmount,
          delivery_time: deliveryTime || "7 Days",
          status: 'SUBMITTED',
          items: {
            create: quotationItemsData
          }
        }
      });
      return NextResponse.json({ success: true, quotation });
    }

    if (action === 'CREATE_PO') {
      const { projectId, vendorId, eta, items, requestId, quotationId, notes } = payload;
      let site = await prisma.site.findFirst({ where: { project_id: projectId } });
      if (!site) {
        site = await prisma.site.create({
          data: { project_id: projectId, company_id: user.company_id, name: "Main Site", location: "Main Location", status: "IN_PROGRESS" }
        });
      }

      // Check Quotation if provided to enforce finalPurchaseRate <= quotedRate (Point 7)
      let dbQuotation: any = null;
      if (quotationId) {
        dbQuotation = await prisma.quotation.findUnique({
          where: { id: quotationId },
          include: { items: { include: { material: true } } }
        });
      }

      for (const item of items) {
        if (!item.materialName) continue;
        const parsedRate = Number(item.rate) || 0;
        let quotedRate = Number(item.quotedRate);

        if (dbQuotation && dbQuotation.items) {
          const qItem = dbQuotation.items.find((qi: any) =>
            qi.material_id === item.materialId ||
            (qi.material?.name && qi.material.name.trim().toLowerCase() === String(item.materialName).trim().toLowerCase())
          );
          if (qItem && qItem.rate !== undefined) {
            quotedRate = qItem.rate;
          }
        }

        if (!isNaN(quotedRate) && quotedRate > 0 && parsedRate > quotedRate) {
          return NextResponse.json({
            error: `Final purchase rate (₹${parsedRate}) cannot exceed the selected quotation rate of ₹${quotedRate} for "${item.materialName}".`
          }, { status: 400 });
        }
      }

      const poResult = await prisma.$transaction(async (tx) => {
        let totalAmount = 0;
        const poItemsData = [];
        const priceVariances = [];

        for (const item of items) {
          if (!item.materialName) continue;
          let material = await tx.material.findFirst({
            where: { name: { equals: item.materialName.trim(), mode: 'insensitive' } }
          });
          if (!material) {
            material = await tx.material.create({
              data: { name: item.materialName.trim(), unit: item.unit || 'pcs', company_id: user.company_id }
            });
          }
          const parsedQty = Number(item.quantity) || 1;
          const parsedRate = Number(item.rate) || 0;
          const quotedRate = Number(item.quotedRate) !== undefined && !isNaN(Number(item.quotedRate)) ? Number(item.quotedRate) : parsedRate;
          const total = parsedQty * parsedRate;
          totalAmount += total;

          // ─── Cumulative Over-procurement Validation (Point 4) ───
          const boqItems = await tx.bOQItem.findMany({
            where: {
              category: { boq: { project_id: projectId } },
              OR: [
                { material_id: material.id },
                { description: { equals: item.materialName.trim(), mode: 'insensitive' } },
                { code: item.materialName.trim() }
              ]
            }
          });

          if (boqItems.length > 0) {
            const boqItem = boqItems[0];
            const plannedQty = Number(boqItem.quantity) || 0;

            // Sum active/non-cancelled ordered quantities
            const activePoItems = await tx.purchaseOrderItem.findMany({
              where: {
                purchase_order: {
                  project_id: projectId,
                  status: { notIn: ['CANCELLED', 'REJECTED'] }
                },
                OR: [
                  { material_id: material.id },
                  { material: { name: { equals: item.materialName.trim(), mode: 'insensitive' } } }
                ]
              }
            });
            const totalActiveOrdered = activePoItems.reduce((sum, pi) => sum + (Number(pi.quantity) || 0), 0);

            // Sum rejected quantities from GRNs to reopen unfulfilled procurement
            const grnItems = await tx.goodsReceiptNoteItem.findMany({
              where: {
                grn: {
                  purchase_order: {
                    project_id: projectId,
                    status: { notIn: ['CANCELLED'] }
                  }
                },
                material_id: material.id
              },
              include: { grn: true }
            });

            let totalRejected = 0;
            for (const gi of grnItems) {
              if (gi.grn.quality_status === 'REJECTED') {
                totalRejected += Number(gi.received_qty) || 0;
              } else {
                totalRejected += (Number(gi.rejected_qty) || 0) + (Number(gi.damaged_qty) || 0);
              }
            }

            const netCommitted = Math.max(0, totalActiveOrdered - totalRejected);
            const remainingToOrder = Math.max(0, plannedQty - netCommitted);

            if (parsedQty > remainingToOrder) {
              throw new Error(
                `Cannot order ${parsedQty} ${item.unit || 'units'} of "${item.materialName}". Planned quantity is ${plannedQty}, already active/ordered: ${netCommitted}. Remaining allowable quantity to order is ${remainingToOrder}.`
              );
            }
          }

          poItemsData.push({
            material_id: material.id,
            quantity: parsedQty,
            unit_price: parsedRate,
            total: total
          });

          priceVariances.push({
            materialName: item.materialName,
            materialId: material.id,
            quotedRate: quotedRate,
            boughtRate: parsedRate,
            quantity: parsedQty,
            varianceAmount: (parsedRate - quotedRate) * parsedQty
          });
        }

        if (poItemsData.length === 0) {
          throw new Error('No valid items provided');
        }

        const poNumber = `PO-${Math.floor(Math.random() * 100000)}`;

        const poMeta = JSON.stringify({
          userNotes: notes || '',
          quotationId: quotationId || null,
          requestId: requestId || null,
          priceVariances
        });

        const po = await tx.purchaseOrder.create({
          data: {
            po_number: poNumber,
            vendor_id: vendorId,
            project_id: projectId,
            site_id: site.id,
            created_by: user.sub,
            status: 'APPROVED',
            total_amount: totalAmount,
            company_id: user.company_id,
            delivery_date: eta ? new Date(eta) : null,
            notes: poMeta,
            items: {
              create: poItemsData
            }
          }
        });

        // Lock Material Requirement & set ordered_quantity (Point 8)
        if (requestId) {
          const firstItemQty = items.length > 0 ? (Number(items[0].quantity) || 0) : 0;
          await tx.materialRequest.update({
            where: { id: requestId },
            data: {
              status: 'ORDERED',
              ordered_quantity: firstItemQty,
              notes: `Order placed via PO ${poNumber}`
            }
          });
        } else {
          for (const item of items) {
            if (!item.materialName) continue;
            const parsedQty = Number(item.quantity) || 0;
            const matchingReq = await tx.materialRequest.findFirst({
              where: {
                site_id: site.id,
                status: 'APPROVED',
                material: { name: { equals: item.materialName.trim(), mode: 'insensitive' } }
              }
            });
            if (matchingReq) {
              await tx.materialRequest.update({
                where: { id: matchingReq.id },
                data: {
                  status: 'ORDERED',
                  ordered_quantity: parsedQty,
                  notes: `Auto-linked and locked via PO ${poNumber}`
                }
              });
            }
          }
        }

        if (quotationId) {
          await tx.quotation.update({
            where: { id: quotationId },
            data: { status: 'ACCEPTED' }
          });
        }

        const vendor = await tx.vendor.findUnique({ where: { id: vendorId }, select: { name: true, phone: true } });
        const itemsSummary = items.map((i: any) => i.materialName).filter(Boolean).join(', ');
        await tx.financeDue.create({
          data: {
            company_id: user.company_id,
            project_id: projectId,
            vendor_id: vendorId,
            purchase_order_id: po.id,
            title: `PO ${poNumber} - ${itemsSummary.slice(0, 70) || 'Materials Order'}`,
            party_name: vendor?.name || "Vendor",
            party_phone: vendor?.phone || null,
            party_type: "VENDOR",
            due_type: "VENDOR_PURCHASE",
            total_amount: totalAmount,
            paid_amount: 0,
            remaining_amount: totalAmount,
            due_date: eta ? new Date(eta) : null,
            status: "UNPAID",
            notes: `Auto-generated from Procurement order ${poNumber}`,
            created_by: user.sub,
          }
        });

        return po;
      }, { maxWait: 10000, timeout: 30000 });

      await syncProjectFinancialSnapshots(projectId);
      return NextResponse.json({ success: true, po: poResult });
    }

    if (action === 'UPDATE_PO_STATUS') {
      const { poId, status } = payload;
      const existingPo = await prisma.purchaseOrder.findUnique({ where: { id: poId } });
      if (!existingPo) return NextResponse.json({ error: 'Purchase order not found' }, { status: 404 });

      // Enforce immutability: approved orders cannot be arbitrarily edited
      if (['APPROVED', 'DELIVERED', 'PARTIAL'].includes(existingPo.status) && status === 'DRAFT') {
        return NextResponse.json({
          error: `Purchase order ${existingPo.po_number} is already APPROVED and locked against modification.`
        }, { status: 400 });
      }

      const updated = await prisma.purchaseOrder.update({
        where: { id: poId },
        data: { status }
      });
      await syncProjectFinancialSnapshots(updated.project_id);
      return NextResponse.json({ success: true, po: updated });
    }

    if (action === 'RECEIVE_GOODS') {
      const { projectId, poId, quality, items, billUrl, billFileName, billMimeType, deliveryDate, deliveryTime, deliverySpeed, remarks } = payload;
      const po = await prisma.purchaseOrder.findUnique({ 
        where: { id: poId },
        include: { items: { include: { material: true } } }
      });
      if (!po) return NextResponse.json({ error: 'Purchase Order not found' }, { status: 400 });
      let siteId = po.site_id;
      if (!siteId) {
        const site = await prisma.site.findFirst({ where: { project_id: po.project_id || projectId } });
        if (site) {
          siteId = site.id;
        } else {
          const newSite = await prisma.site.create({
            data: {
              project_id: po.project_id || projectId,
              company_id: user.company_id,
              name: "Main Site",
              location: "Main Location",
              status: "IN_PROGRESS"
            }
          });
          siteId = newSite.id;
        }
      }

      const result = await prisma.$transaction(async (tx) => {
        const grnItemsData = [];
        const itemAcceptedMap: Array<{ material_id: string; acceptedQty: number; poItemId?: string }> = [];

        for (const item of (items || [])) {
          const parsedQty = Number(item.receivedQty) || 0;
          if (parsedQty <= 0) continue;
          
          const searchVal = String(item.poItemId || item.id || "").trim().toLowerCase();
          const matSearch = String(item.materialName || "").trim().toLowerCase();
          
          let poItem = po.items.find(i => 
            i.id === item.poItemId || 
            i.material_id === item.materialId ||
            (searchVal && (i.id.toLowerCase() === searchVal || i.material_id.toLowerCase() === searchVal)) ||
            (matSearch && i.material?.name.toLowerCase() === matSearch) ||
            (searchVal && i.material?.name.toLowerCase() === searchVal)
          );

          if (!poItem && po.items.length === 1 && !matSearch) {
            poItem = po.items[0];
          }
          
          let materialId = poItem?.material_id;
          let orderedQty = poItem ? poItem.quantity : parsedQty;

          if (!poItem) {
            const rawName = item.materialName || item.poItemId;
            if (rawName) {
              let material = await tx.material.findFirst({
                where: {
                  company_id: user.company_id,
                  name: { equals: rawName, mode: 'insensitive' }
                }
              });
              if (!material) {
                material = await tx.material.create({
                  data: {
                    name: rawName,
                    unit: item.unit || 'units',
                    company_id: user.company_id
                  }
                });
              }
              materialId = material.id;
            }
          }

          if (!materialId) continue;

          // ─── Determine Accepted vs Rejected Quantities (Point 6) ───
          let rejectedQty = 0;
          let acceptedQty = 0;

          if (quality === 'REJECTED') {
            acceptedQty = 0;
            rejectedQty = parsedQty;
          } else if (quality === 'PARTIAL') {
            rejectedQty = Math.max(0, Math.min(parsedQty, Number(item.rejectedQty) || 0));
            acceptedQty = Math.max(0, parsedQty - rejectedQty);
          } else {
            acceptedQty = parsedQty;
            rejectedQty = 0;
          }

          grnItemsData.push({
            material_id: materialId,
            ordered_qty: orderedQty,
            received_qty: parsedQty,
            rejected_qty: rejectedQty,
            damaged_qty: quality === 'REJECTED' ? parsedQty : (Number(item.damagedQty) || rejectedQty),
            short_supply: 0
          });

          itemAcceptedMap.push({
            material_id: materialId,
            acceptedQty,
            poItemId: poItem?.id
          });
        }
        
        if (grnItemsData.length === 0) throw new Error("No valid items to receive or received quantity is 0");

        let deliveryTimestamp = new Date();
        if (deliveryDate) {
          if (deliveryTime) {
            const parsedDt = new Date(`${deliveryDate}T${deliveryTime}`);
            if (!isNaN(parsedDt.getTime())) deliveryTimestamp = parsedDt;
            else deliveryTimestamp = new Date(deliveryDate);
          } else {
            deliveryTimestamp = new Date(deliveryDate);
          }
        }

        const speedTag = deliverySpeed ? `[Speed: ${deliverySpeed}]` : '';
        const timeTag = deliveryTime ? `[Time: ${deliveryTime}]` : '';
        const metaPrefix = [timeTag, speedTag].filter(Boolean).join(' ');
        const combinedRemarks = metaPrefix 
          ? `${metaPrefix} ${remarks || ''}`.trim() 
          : (remarks || null);

        const newGrn = await tx.goodsReceiptNote.create({
          data: {
            po_id: poId,
            site_id: siteId,
            received_by: user.sub,
            date: deliveryTimestamp,
            quality_status: quality || "GOOD",
            remarks: combinedRemarks,
            items: {
              create: grnItemsData
            }
          }
        });
        
        if (billUrl && typeof billUrl === "string" && /^https?:\/\//i.test(billUrl.trim())) {
          const cleanUrl = billUrl.trim();
          const inferredMime =
            billMimeType ||
            (cleanUrl.toLowerCase().includes(".pdf") ? "application/pdf" : "image/jpeg");
          const cleanName = String(billFileName || "bill_upload")
            .replace(/[^a-zA-Z0-9._-]/g, "_")
            .slice(0, 120);
          await tx.attachment.create({
            data: {
              entity_type: "GRN",
              entity_id: newGrn.id,
              category: "Bill",
              file_name: cleanName || "bill_upload",
              mime_type: inferredMime,
              secure_url: cleanUrl,
              uploaded_by: user.sub,
              company_id: user.company_id || null,
            },
          });
        }

        // ─── Inventory & PO Increment: ONLY for Accepted Quantities (Point 6) ───
        for (const record of itemAcceptedMap) {
          const { material_id, acceptedQty } = record;
          if (acceptedQty > 0) {
            // Update PO received quantity
            await tx.purchaseOrderItem.updateMany({
              where: { purchase_order_id: poId, material_id },
              data: { received_quantity: { increment: acceptedQty } }
            });
            
            let invItem = await tx.inventoryItem.findFirst({
              where: { site_id: siteId, material_id }
            });
            if (invItem) {
              await tx.inventoryItem.update({
                where: { id: invItem.id },
                data: { quantity: { increment: acceptedQty } }
              });
            } else {
              invItem = await tx.inventoryItem.create({
                data: { site_id: siteId, material_id, quantity: acceptedQty, company_id: user.company_id }
              });
            }
            await tx.inventoryTransaction.create({
              data: {
                item_id: invItem.id,
                type: 'GRN_RECEIPT',
                quantity: acceptedQty,
                user_id: user.sub,
                notes: `GRN ${newGrn.id} accepted receipt`
              }
            });
          }
        }

        // Update PO status based on accepted received quantities
        const updatedPoItems = await tx.purchaseOrderItem.findMany({
          where: { purchase_order_id: poId }
        });
        const allReceived = updatedPoItems.length > 0 && updatedPoItems.every(pi => (pi.received_quantity || 0) >= pi.quantity);
        const anyReceived = updatedPoItems.some(pi => (pi.received_quantity || 0) > 0);
        await tx.purchaseOrder.update({
          where: { id: poId },
          data: { status: allReceived ? 'DELIVERED' : (anyReceived ? 'PARTIAL' : po.status) }
        });

        return newGrn;
      }, { maxWait: 10000, timeout: 30000 });

      await syncProjectFinancialSnapshots(po.project_id || projectId);
      return NextResponse.json({ success: true, grn: result });
    }

    if (action === 'CONSUME_MATERIAL') {
      const { projectId, items } = payload;
      const sites = await prisma.site.findMany({ where: { project_id: projectId }, select: { id: true } });
      let siteIds = sites.map(s => s.id);
      
      let defaultSite = sites.length > 0 ? sites[0] : null;
      if (!defaultSite) {
        defaultSite = await prisma.site.create({
          data: { project_id: projectId, company_id: user.company_id, name: "Main Site", location: "Main Location", status: "IN_PROGRESS" }
        });
        siteIds = [defaultSite.id];
      }
      
      const validItems = (items || []).filter((i: any) => Number(i.quantity) > 0);
      if (validItems.length === 0) {
        return NextResponse.json({ error: 'Please specify at least one material with quantity > 0 to consume' }, { status: 400 });
      }

      // Pre-check stock levels to provide clear, actionable feedback
      for (const item of validItems) {
        const parsedQty = Number(item.quantity) || 0;
        
        let invItem = null;
        if (item.inventoryItemId) {
          invItem = await prisma.inventoryItem.findFirst({
            where: { id: item.inventoryItemId, site_id: { in: siteIds } },
            include: { material: true }
          });
        }
        
        if (!invItem && item.materialName) {
          // Find inventory item for this project matching material name with available stock
          invItem = await prisma.inventoryItem.findFirst({
            where: {
              site_id: { in: siteIds },
              material: { name: { equals: item.materialName.trim(), mode: 'insensitive' } },
              quantity: { gt: 0 }
            },
            include: { material: true }
          });
          
          if (!invItem) {
            // Find any inventory item matching the name to check its stock
            invItem = await prisma.inventoryItem.findFirst({
              where: {
                site_id: { in: siteIds },
                material: { name: { equals: item.materialName.trim(), mode: 'insensitive' } }
              },
              include: { material: true }
            });
          }
        }

        const materialLabel = invItem?.material?.name || item.materialName || 'Material';

        if (!invItem) {
          return NextResponse.json({
            error: `Material "${materialLabel}" is not registered in site inventory (0 available).`
          }, { status: 400 });
        }

        const currentStock = invItem.quantity || 0;
        if (currentStock <= 0) {
          return NextResponse.json({
            error: `Cannot consume "${materialLabel}". It is currently out of stock (0 available).`
          }, { status: 400 });
        }
        if (currentStock < parsedQty) {
          return NextResponse.json({
            error: `Cannot consume ${parsedQty} of "${materialLabel}". Available stock is only ${currentStock}.`
          }, { status: 400 });
        }
      }

      const result = await prisma.$transaction(async (tx) => {
        const consumptions = [];
        for (const item of validItems) {
          const parsedQty = Number(item.quantity) || 0;
          
          let invItem = null;
          if (item.inventoryItemId) {
            invItem = await tx.inventoryItem.findFirst({
              where: { id: item.inventoryItemId, site_id: { in: siteIds } },
              include: { material: true }
            });
          }
          
          if (!invItem && item.materialName) {
            invItem = await tx.inventoryItem.findFirst({
              where: {
                site_id: { in: siteIds },
                material: { name: { equals: item.materialName.trim(), mode: 'insensitive' } },
                quantity: { gte: parsedQty }
              },
              include: { material: true }
            });
            if (!invItem) {
              invItem = await tx.inventoryItem.findFirst({
                where: {
                  site_id: { in: siteIds },
                  material: { name: { equals: item.materialName.trim(), mode: 'insensitive' } }
                },
                include: { material: true }
              });
            }
          }

          if (!invItem || (invItem.quantity || 0) < parsedQty) {
            const materialLabel = invItem?.material?.name || item.materialName || 'Material';
            throw new Error(`Insufficient stock for "${materialLabel}". Available: ${invItem ? invItem.quantity : 0}`);
          }

          // Decrement exact inventory item
          await tx.inventoryItem.update({
            where: { id: invItem.id },
            data: { quantity: { decrement: parsedQty } }
          });

          // Create inventory transaction
          await tx.inventoryTransaction.create({
            data: { item_id: invItem.id, type: 'MATERIAL_ISSUE', quantity: parsedQty, user_id: user.sub }
          });

          // Create consumption record
          const consumption = await tx.materialConsumption.create({
            data: { 
              site_id: invItem.site_id, 
              material_id: invItem.material_id, 
              quantity: parsedQty, 
              date: new Date() 
            }
          });
          consumptions.push(consumption);

          // Update BOQ item if matched
          const boqItems = await tx.bOQItem.findMany({
            where: { 
              OR: [
                { material_id: invItem.material_id },
                { description: { equals: invItem.material.name, mode: 'insensitive' } }
              ],
              category: { boq: { project_id: projectId } }
            }
          });

          if (boqItems.length > 0) {
            await tx.bOQItem.update({
              where: { id: boqItems[0].id },
              data: { used_quantity: { increment: parsedQty } }
            });
          }
        }
        return consumptions;
      }, { maxWait: 10000, timeout: 30000 });
      return NextResponse.json({ success: true, consumptions: result });
    }

    if (action === 'DIRECT_MATERIAL_ENTRY') {
      const {
        projectId,
        vendorId,
        quickVendor,
        items,
        paymentMode = 'PAID', // 'PAID' | 'PARTIAL' | 'CREDIT'
        paidAmount,
        paymentMethod = 'UPI',
        dueDate,
        quality = 'GOOD',
        deliveryDate,
        deliveryTime,
        deliveryTimestampIso,
        deliverySpeed = 'ON_TIME',
        challanNumber,
        remarks,
        billUrl,
        billFileName,
        billMimeType,
      } = payload;

      if (!projectId) {
        return NextResponse.json({ error: 'projectId is required' }, { status: 400 });
      }
      const validRawItems = (items || []).filter(
        (it: any) => String(it.materialName || '').trim().length > 0
      );
      if (validRawItems.length === 0) {
        return NextResponse.json(
          { error: 'Please enter at least one material item.' },
          { status: 400 }
        );
      }

      const entryResult = await prisma.$transaction(async (tx) => {
        // 1. Ensure Project Site
        let site = await tx.site.findFirst({ where: { project_id: projectId } });
        if (!site) {
          site = await tx.site.create({
            data: {
              project_id: projectId,
              company_id: user.company_id,
              name: 'Main Site',
              location: 'Main Location',
              status: 'IN_PROGRESS',
            },
          });
        }

        // 2. Resolve or Create Connected Vendor (completely optional)
        let resolvedVendor: any = null;
        if (vendorId && vendorId !== '__NEW__' && vendorId !== '__DIRECT__') {
          resolvedVendor = await tx.vendor.findUnique({ where: { id: vendorId } });
        }
        if (!resolvedVendor && quickVendor?.name?.trim()) {
          const vName = quickVendor.name.trim();
          resolvedVendor = await tx.vendor.findFirst({
            where: {
              company_id: user.company_id,
              name: { equals: vName, mode: 'insensitive' },
            },
          });
          if (!resolvedVendor) {
            resolvedVendor = await tx.vendor.create({
              data: {
                company_id: user.company_id,
                name: vName,
                phone: quickVendor.phone?.trim() || null,
                contact_person: quickVendor.contact_person?.trim() || null,
                category: quickVendor.category?.trim() || 'Suppliers',
                is_active: true,
              },
            });
          }
        }
        if (!resolvedVendor) {
          resolvedVendor = await tx.vendor.findFirst({
            where: {
              company_id: user.company_id,
              name: { equals: 'Direct Market Purchase', mode: 'insensitive' },
            },
          });
          if (!resolvedVendor) {
            resolvedVendor = await tx.vendor.create({
              data: {
                company_id: user.company_id,
                name: 'Direct Market Purchase',
                category: 'Suppliers',
                is_active: true,
              },
            });
          }
        }

        // 3. Resolve Materials, Qty/Rate OR Direct Total Amount
        let totalOrderedAmount = 0;
        let totalAcceptedAmount = 0;
        const poItemsData: any[] = [];
        const grnItemsData: any[] = [];
        const acceptedInvRecords: Array<{ materialId: string; acceptedQty: number }> = [];
        const itemLabels: string[] = [];

        for (const it of validRawItems) {
          const cleanName = String(it.materialName).trim();
          const rawQty = Number(it.quantity) || 0;
          const canAttachAmount = financePrivileged || field;
          const rawRate = canAttachAmount ? Math.max(0, Number(it.rate) || 0) : 0;
          const rawTotalInput = canAttachAmount ? (it.totalAmount ?? it.amount ?? it.total) : undefined;
          const hasExplicitTotal =
            canAttachAmount &&
            rawTotalInput !== undefined &&
            rawTotalInput !== null &&
            String(rawTotalInput).trim() !== '' &&
            !isNaN(Number(rawTotalInput));
          const explicitTotal = hasExplicitTotal ? Math.max(0, Number(rawTotalInput) || 0) : 0;

          const isLumpsum = rawQty <= 0;
          const qty = isLumpsum ? 1 : rawQty;
          const unit = isLumpsum
            ? (String(it.unit || '').trim() || 'lumpsum')
            : (String(it.unit || '').trim() || 'nos');

          const lineTotal = hasExplicitTotal ? explicitTotal : qty * rawRate;
          const rate = rawRate > 0 ? rawRate : (qty > 0 ? Math.round((lineTotal / qty) * 100) / 100 : 0);

          let material = await tx.material.findFirst({
            where: {
              company_id: user.company_id,
              name: { equals: cleanName, mode: 'insensitive' },
            },
          });
          if (!material) {
            material = await tx.material.create({
              data: {
                name: cleanName,
                unit,
                category: it.category || null,
                preferred_vendor_id: resolvedVendor.id,
                company_id: user.company_id,
              },
            });
          }

          let rejectedQty = 0;
          let acceptedQty = qty;
          if (quality === 'REJECTED') {
            acceptedQty = 0;
            rejectedQty = qty;
          } else if (quality === 'PARTIAL') {
            rejectedQty = Math.max(0, Math.min(qty, Number(it.rejectedQty) || 0));
            acceptedQty = Math.max(0, qty - rejectedQty);
          }

          const acceptedLineTotal =
            acceptedQty === qty
              ? lineTotal
              : qty > 0
              ? Math.round((lineTotal * (acceptedQty / qty)) * 100) / 100
              : 0;

          totalOrderedAmount += lineTotal;
          totalAcceptedAmount += acceptedLineTotal;
          itemLabels.push(isLumpsum ? cleanName : `${cleanName} (${qty} ${unit})`);

          poItemsData.push({
            material_id: material.id,
            quantity: qty,
            received_quantity: acceptedQty,
            unit_price: rate,
            total: lineTotal,
          });

          grnItemsData.push({
            material_id: material.id,
            ordered_qty: qty,
            received_qty: qty,
            rejected_qty: rejectedQty,
            damaged_qty: quality === 'REJECTED' ? qty : rejectedQty,
            short_supply: 0,
          });

          if (acceptedQty > 0) {
            acceptedInvRecords.push({ materialId: material.id, acceptedQty });
          }
        }

        // 4. Calendar Date (@db.Date) & Timestamp (IST-safe)
        const { dayStart } = getIstDayWindow();
        const dateOnly = deliveryDate ? new Date(String(deliveryDate).slice(0, 10)) : dayStart;
        const resolvedDateOnly = !isNaN(dateOnly.getTime()) ? dateOnly : dayStart;

        let deliveryTimestamp = new Date();
        if (deliveryTimestampIso) {
          const parsedIso = new Date(deliveryTimestampIso);
          if (!isNaN(parsedIso.getTime())) deliveryTimestamp = parsedIso;
        } else if (deliveryDate) {
          const parsedDt = deliveryTime
            ? new Date(`${String(deliveryDate).slice(0, 10)}T${deliveryTime}`)
            : resolvedDateOnly;
          if (!isNaN(parsedDt.getTime())) deliveryTimestamp = parsedDt;
        }

        const entryCode = `MAT-${Date.now().toString().slice(-6)}`;
        const poMeta = JSON.stringify({
          entryType: 'DIRECT_MATERIAL_ENTRY',
          challanNumber: challanNumber?.trim() || '',
          userNotes: remarks?.trim() || '',
          paymentMode,
          paymentMethod,
        });

        // 5. Create PO (Connected to Project Budgets, Dashboard & Finance Summary)
        const po = await tx.purchaseOrder.create({
          data: {
            po_number: entryCode,
            vendor_id: resolvedVendor.id,
            project_id: projectId,
            site_id: site.id,
            created_by: user.sub,
            status: quality === 'REJECTED' ? 'CANCELLED' : 'DELIVERED',
            total_amount: quality === 'REJECTED' ? 0 : totalAcceptedAmount,
            company_id: user.company_id,
            delivery_date: resolvedDateOnly,
            notes: poMeta,
            items: { create: poItemsData },
          },
        });

        // 6. Create GRN (Powers the "Materials" tab list & PDF)
        const speedTag = deliverySpeed ? `[Speed: ${deliverySpeed}]` : '';
        const timeTag = deliveryTime ? `[Time: ${deliveryTime}]` : '';
        const challanTag = challanNumber?.trim() ? `[Challan: ${challanNumber.trim()}]` : '';
        const combinedRemarks = [timeTag, speedTag, challanTag, remarks?.trim()].filter(Boolean).join(' ') || null;

        const newGrn = await tx.goodsReceiptNote.create({
          data: {
            po_id: po.id,
            site_id: site.id,
            received_by: user.sub,
            date: deliveryTimestamp,
            status: quality === 'REJECTED' ? 'DISPUTED' : 'VERIFIED',
            quality_status: quality,
            remarks: combinedRemarks,
            items: { create: grnItemsData },
          },
        });

        if (billUrl && typeof billUrl === 'string' && /^https?:\/\//i.test(billUrl.trim())) {
          const cleanUrl = billUrl.trim();
          const inferredMime =
            billMimeType ||
            (cleanUrl.toLowerCase().includes('.pdf') ? 'application/pdf' : 'image/jpeg');
          const cleanName = String(
            billFileName || (challanNumber?.trim() ? `challan_${challanNumber.trim()}` : 'bill_upload')
          )
            .replace(/[^a-zA-Z0-9._-]/g, '_')
            .slice(0, 120);
          await tx.attachment.create({
            data: {
              entity_type: 'GRN',
              entity_id: newGrn.id,
              category: 'Bill',
              file_name: cleanName || 'bill_upload',
              mime_type: inferredMime,
              secure_url: cleanUrl,
              uploaded_by: user.sub,
              company_id: user.company_id || null,
            },
          });
        }

        // 7. Update Site Inventory
        for (const rec of acceptedInvRecords) {
          let invItem = await tx.inventoryItem.findFirst({
            where: { site_id: site.id, material_id: rec.materialId },
          });
          if (invItem) {
            await tx.inventoryItem.update({
              where: { id: invItem.id },
              data: { quantity: { increment: rec.acceptedQty } },
            });
          } else {
            invItem = await tx.inventoryItem.create({
              data: {
                site_id: site.id,
                material_id: rec.materialId,
                quantity: rec.acceptedQty,
                company_id: user.company_id,
              },
            });
          }
          await tx.inventoryTransaction.create({
            data: {
              item_id: invItem.id,
              type: 'GRN_RECEIPT',
              quantity: rec.acceptedQty,
              user_id: user.sub,
              notes: `Material Entry ${entryCode}`,
            },
          });
        }

        // 8. Finance Connection: FinanceDue + Cashbook Outflow (zero double count!)
        if (quality !== 'REJECTED' && totalAcceptedAmount > 0 && user.company_id) {
          let paidNow = 0;
          if (paymentMode === 'PAID') {
            paidNow = totalAcceptedAmount;
          } else if (paymentMode === 'PARTIAL') {
            paidNow = Math.max(0, Math.min(totalAcceptedAmount, Number(paidAmount) || 0));
          } else {
            paidNow = 0;
          }

          const remaining = Math.max(0, totalAcceptedAmount - paidNow);
          const dueStatus = remaining <= 0.01 ? 'PAID' : paidNow > 0 ? 'PARTIAL' : 'UNPAID';

          let mappedMethod: 'CASH' | 'BANK_TRANSFER' | 'CHEQUE' | 'UPI' | 'OTHER' = 'UPI';
          const upMethod = String(paymentMethod || 'UPI').toUpperCase();
          if (upMethod === 'CASH') mappedMethod = 'CASH';
          else if (upMethod === 'BANK_TRANSFER' || upMethod === 'NEFT') mappedMethod = 'BANK_TRANSFER';
          else if (upMethod === 'CHEQUE') mappedMethod = 'CHEQUE';
          else if (upMethod === 'OTHER') mappedMethod = 'OTHER';

          const summaryLabel = itemLabels.slice(0, 3).join(', ');
          const dueRecord = await tx.financeDue.create({
            data: {
              company_id: user.company_id,
              project_id: projectId,
              vendor_id: resolvedVendor.id,
              purchase_order_id: po.id,
              title: `${entryCode} · ${summaryLabel.slice(0, 75)}`,
              party_name: resolvedVendor.name,
              party_phone: resolvedVendor.phone || null,
              party_type: 'VENDOR',
              due_type: 'VENDOR_PURCHASE',
              total_amount: totalAcceptedAmount,
              paid_amount: paidNow,
              remaining_amount: remaining,
              due_date: dueDate ? new Date(dueDate) : null,
              status: dueStatus as any,
              notes: challanNumber?.trim()
                ? `Challan #${challanNumber.trim()}${remarks?.trim() ? ` — ${remarks.trim()}` : ''}`
                : remarks?.trim() || `Direct material entry ${entryCode}`,
              created_by: user.sub,
            },
          });

          if (paidNow > 0) {
            await Promise.all([
              tx.duePayment.create({
                data: {
                  due_id: dueRecord.id,
                  company_id: user.company_id,
                  amount: paidNow,
                  payment_date: deliveryTimestamp,
                  payment_method: mappedMethod,
                  reference: challanNumber?.trim() || entryCode,
                  notes: `Paid during material entry ${entryCode}`,
                  created_by: user.sub,
                },
              }),
              tx.cashbook.create({
                data: {
                  company_id: user.company_id,
                  project_id: projectId,
                  vendor_id: resolvedVendor.id,
                  recorded_by: user.sub,
                  type: 'DEBIT',
                  amount: paidNow,
                  category: 'Materials',
                  description: `Materials: ${summaryLabel.slice(0, 65)} (${resolvedVendor.name})`,
                  reference: challanNumber?.trim() || entryCode,
                  date: resolvedDateOnly,
                },
              }),
            ]);
          }
        }

        return { grn: newGrn, po, vendor: resolvedVendor, totalAcceptedAmount, totalOrderedAmount };
      }, { maxWait: 10000, timeout: 30000 });

      await syncProjectFinancialSnapshots(projectId);
      return NextResponse.json({ success: true, ...entryResult });
    }

    if (action === 'UPDATE_MATERIAL_ENTRY') {
      if (!owner) {
        return NextResponse.json({ success: false, error: 'Only Admin / Builder can edit material entries.' }, { status: 403 });
      }

      const {
        grnId,
        projectId,
        vendorId,
        quickVendor,
        items,
        paymentMode = 'PAID',
        paidAmount,
        paymentMethod = 'UPI',
        dueDate,
        quality = 'GOOD',
        deliveryDate,
        deliveryTime,
        deliverySpeed = 'ON_TIME',
        challanNumber,
        remarks,
        billUrl,
        billFileName,
        billMimeType,
      } = payload;

      if (!grnId) {
        return NextResponse.json({ error: 'grnId is required' }, { status: 400 });
      }

      const validRawItems = (items || []).filter(
        (it: any) => String(it.materialName || '').trim().length > 0
      );
      if (validRawItems.length === 0) {
        return NextResponse.json({ error: 'Please enter at least one material item.' }, { status: 400 });
      }

      const existingGrn = await prisma.goodsReceiptNote.findUnique({
        where: { id: grnId },
        include: {
          items: true,
          purchase_order: { include: { items: true } },
        },
      });
      if (!existingGrn || !existingGrn.purchase_order) {
        return NextResponse.json({ error: 'Material entry not found' }, { status: 404 });
      }

      const effectiveProjectId = existingGrn.purchase_order.project_id || projectId;
      const entryCode = existingGrn.purchase_order.po_number;

      const updatedResult = await prisma.$transaction(async (tx) => {
        // 1. Roll back previous accepted inventory
        for (const item of existingGrn.items) {
          let prevAccepted = 0;
          if (existingGrn.quality_status !== 'REJECTED') {
            const rej = (Number(item.rejected_qty) || 0) + (Number(item.damaged_qty) || 0);
            prevAccepted = existingGrn.quality_status === 'PARTIAL'
              ? Math.max(0, (Number(item.received_qty) || 0) - rej)
              : (Number(item.received_qty) || 0);
          }
          if (prevAccepted > 0) {
            const invItem = await tx.inventoryItem.findFirst({
              where: { site_id: existingGrn.site_id, material_id: item.material_id },
            });
            if (invItem) {
              await tx.inventoryItem.update({
                where: { id: invItem.id },
                data: { quantity: Math.max(0, (invItem.quantity || 0) - prevAccepted) },
              });
              await tx.inventoryTransaction.create({
                data: {
                  item_id: invItem.id,
                  type: 'ADJUST',
                  quantity: prevAccepted,
                  user_id: user.sub,
                  notes: `Admin edit rollback on ${entryCode}`,
                },
              });
            }
          }
        }

        // 2. Resolve vendor
        let resolvedVendor: any = null;
        if (vendorId && vendorId !== '__NEW__' && vendorId !== '__DIRECT__') {
          resolvedVendor = await tx.vendor.findUnique({ where: { id: vendorId } });
        }
        if (!resolvedVendor && quickVendor?.name?.trim()) {
          const vName = quickVendor.name.trim();
          resolvedVendor = await tx.vendor.findFirst({
            where: { company_id: user.company_id, name: { equals: vName, mode: 'insensitive' } },
          });
          if (!resolvedVendor) {
            resolvedVendor = await tx.vendor.create({
              data: {
                company_id: user.company_id,
                name: vName,
                phone: quickVendor.phone?.trim() || null,
                contact_person: quickVendor.contact_person?.trim() || null,
                category: quickVendor.category?.trim() || 'Suppliers',
                is_active: true,
              },
            });
          }
        }
        if (!resolvedVendor) {
          resolvedVendor = await tx.vendor.findUnique({ where: { id: existingGrn.purchase_order.vendor_id } });
        }

        // 3. Recompute updated items, optional Qty/Rate OR Total Amount
        let totalAcceptedAmount = 0;
        const poItemsData: any[] = [];
        const grnItemsData: any[] = [];
        const acceptedInvRecords: Array<{ materialId: string; acceptedQty: number }> = [];
        const itemLabels: string[] = [];

        for (const it of validRawItems) {
          const cleanName = String(it.materialName).trim();
          const rawQty = Number(it.quantity) || 0;
          const rawRate = Math.max(0, Number(it.rate) || 0);
          const rawTotalInput = it.totalAmount ?? it.amount ?? it.total;
          const hasExplicitTotal =
            rawTotalInput !== undefined &&
            rawTotalInput !== null &&
            String(rawTotalInput).trim() !== '' &&
            !isNaN(Number(rawTotalInput));
          const explicitTotal = hasExplicitTotal ? Math.max(0, Number(rawTotalInput) || 0) : 0;

          const isLumpsum = rawQty <= 0;
          const qty = isLumpsum ? 1 : rawQty;
          const unit = isLumpsum
            ? (String(it.unit || '').trim() || 'lumpsum')
            : (String(it.unit || '').trim() || 'nos');

          const lineTotal = hasExplicitTotal ? explicitTotal : qty * rawRate;
          const rate = rawRate > 0 ? rawRate : (qty > 0 ? Math.round((lineTotal / qty) * 100) / 100 : 0);

          let material = await tx.material.findFirst({
            where: { company_id: user.company_id, name: { equals: cleanName, mode: 'insensitive' } },
          });
          if (!material) {
            material = await tx.material.create({
              data: {
                name: cleanName,
                unit,
                category: it.category || null,
                preferred_vendor_id: resolvedVendor.id,
                company_id: user.company_id,
              },
            });
          }

          let rejectedQty = 0;
          let acceptedQty = qty;
          if (quality === 'REJECTED') {
            acceptedQty = 0;
            rejectedQty = qty;
          } else if (quality === 'PARTIAL') {
            rejectedQty = Math.max(0, Math.min(qty, Number(it.rejectedQty) || 0));
            acceptedQty = Math.max(0, qty - rejectedQty);
          }

          const acceptedLineTotal =
            acceptedQty === qty
              ? lineTotal
              : qty > 0
              ? Math.round((lineTotal * (acceptedQty / qty)) * 100) / 100
              : 0;

          totalAcceptedAmount += acceptedLineTotal;
          itemLabels.push(isLumpsum ? cleanName : `${cleanName} (${qty} ${unit})`);

          poItemsData.push({
            purchase_order_id: existingGrn.po_id,
            material_id: material.id,
            quantity: qty,
            received_quantity: acceptedQty,
            unit_price: rate,
            total: lineTotal,
          });

          grnItemsData.push({
            grn_id: existingGrn.id,
            material_id: material.id,
            ordered_qty: qty,
            received_qty: qty,
            rejected_qty: rejectedQty,
            damaged_qty: quality === 'REJECTED' ? qty : rejectedQty,
            short_supply: 0,
          });

          if (acceptedQty > 0) {
            acceptedInvRecords.push({ materialId: material.id, acceptedQty });
          }
        }

        // 4. Dates & Remarks
        const { dayStart } = getIstDayWindow();
        const dateOnly = deliveryDate
          ? new Date(String(deliveryDate).slice(0, 10))
          : existingGrn.purchase_order.delivery_date || dayStart;
        const resolvedDateOnly = !isNaN(dateOnly.getTime()) ? dateOnly : dayStart;
        let deliveryTimestamp = existingGrn.date || new Date();
        if (deliveryDate) {
          const parsedDt = deliveryTime
            ? new Date(`${String(deliveryDate).slice(0, 10)}T${deliveryTime}`)
            : resolvedDateOnly;
          if (!isNaN(parsedDt.getTime())) deliveryTimestamp = parsedDt;
        }

        const poMeta = JSON.stringify({
          entryType: 'DIRECT_MATERIAL_ENTRY',
          challanNumber: challanNumber?.trim() || '',
          userNotes: remarks?.trim() || '',
          paymentMode,
          paymentMethod,
        });

        await tx.purchaseOrderItem.deleteMany({ where: { purchase_order_id: existingGrn.po_id } });
        await tx.purchaseOrderItem.createMany({ data: poItemsData });

        const po = await tx.purchaseOrder.update({
          where: { id: existingGrn.po_id },
          data: {
            vendor_id: resolvedVendor.id,
            status: quality === 'REJECTED' ? 'CANCELLED' : 'DELIVERED',
            total_amount: quality === 'REJECTED' ? 0 : totalAcceptedAmount,
            delivery_date: resolvedDateOnly,
            notes: poMeta,
          },
        });

        await tx.goodsReceiptNoteItem.deleteMany({ where: { grn_id: existingGrn.id } });
        await tx.goodsReceiptNoteItem.createMany({ data: grnItemsData });

        const speedTag = deliverySpeed ? `[Speed: ${deliverySpeed}]` : '';
        const timeTag = deliveryTime ? `[Time: ${deliveryTime}]` : '';
        const challanTag = challanNumber?.trim() ? `[Challan: ${challanNumber.trim()}]` : '';
        const combinedRemarks = [timeTag, speedTag, challanTag, remarks?.trim()].filter(Boolean).join(' ') || null;

        const grn = await tx.goodsReceiptNote.update({
          where: { id: existingGrn.id },
          data: {
            date: deliveryTimestamp,
            status: quality === 'REJECTED' ? 'DISPUTED' : 'VERIFIED',
            quality_status: quality,
            remarks: combinedRemarks,
          },
        });

        if (billUrl !== undefined) {
          await tx.attachment.deleteMany({
            where: { entity_type: 'GRN', entity_id: existingGrn.id, category: 'Bill' },
          });
          if (billUrl && typeof billUrl === 'string' && /^https?:\/\//i.test(billUrl.trim())) {
            const cleanUrl = billUrl.trim();
            const inferredMime =
              billMimeType ||
              (cleanUrl.toLowerCase().includes('.pdf') ? 'application/pdf' : 'image/jpeg');
            const cleanName = String(
              billFileName || (challanNumber?.trim() ? `challan_${challanNumber.trim()}` : 'bill_upload')
            )
              .replace(/[^a-zA-Z0-9._-]/g, '_')
              .slice(0, 120);
            await tx.attachment.create({
              data: {
                entity_type: 'GRN',
                entity_id: existingGrn.id,
                category: 'Bill',
                file_name: cleanName || 'bill_upload',
                mime_type: inferredMime,
                secure_url: cleanUrl,
                uploaded_by: user.sub,
                company_id: user.company_id || null,
              },
            });
          }
        }

        // 5. Apply new accepted inventory
        for (const rec of acceptedInvRecords) {
          let invItem = await tx.inventoryItem.findFirst({
            where: { site_id: existingGrn.site_id, material_id: rec.materialId },
          });
          if (invItem) {
            await tx.inventoryItem.update({
              where: { id: invItem.id },
              data: { quantity: { increment: rec.acceptedQty } },
            });
          } else {
            invItem = await tx.inventoryItem.create({
              data: {
                site_id: existingGrn.site_id,
                material_id: rec.materialId,
                quantity: rec.acceptedQty,
                company_id: user.company_id,
              },
            });
          }
          await tx.inventoryTransaction.create({
            data: {
              item_id: invItem.id,
              type: 'GRN_RECEIPT',
              quantity: rec.acceptedQty,
              user_id: user.sub,
              notes: `Admin edit applied to ${entryCode}`,
            },
          });
        }

        // 6. Clean & Rebuild FinanceDue + Cashbook for this PO
        const oldDues = await tx.financeDue.findMany({
          where: { purchase_order_id: existingGrn.po_id },
        });
        for (const due of oldDues) {
          const refCandidates = [`DUE-PAY-${due.id.slice(-6)}`, entryCode].filter(Boolean);
          await tx.cashbook.deleteMany({
            where: {
              project_id: due.project_id || undefined,
              type: 'DEBIT',
              OR: [
                { reference: entryCode },
                { description: { contains: entryCode } },
                { reference: { in: refCandidates } },
                { description: { contains: due.title } },
              ],
            },
          });
        }
        await tx.financeDue.deleteMany({ where: { purchase_order_id: existingGrn.po_id } });

        if (quality !== 'REJECTED' && totalAcceptedAmount > 0 && user.company_id) {
          let paidNow = 0;
          if (paymentMode === 'PAID') paidNow = totalAcceptedAmount;
          else if (paymentMode === 'PARTIAL') {
            paidNow = Math.max(0, Math.min(totalAcceptedAmount, Number(paidAmount) || 0));
          }

          const remaining = Math.max(0, totalAcceptedAmount - paidNow);
          const dueStatus = remaining <= 0.01 ? 'PAID' : paidNow > 0 ? 'PARTIAL' : 'UNPAID';

          let mappedMethod: 'CASH' | 'BANK_TRANSFER' | 'CHEQUE' | 'UPI' | 'OTHER' = 'UPI';
          const upMethod = String(paymentMethod || 'UPI').toUpperCase();
          if (upMethod === 'CASH') mappedMethod = 'CASH';
          else if (upMethod === 'BANK_TRANSFER' || upMethod === 'NEFT') mappedMethod = 'BANK_TRANSFER';
          else if (upMethod === 'CHEQUE') mappedMethod = 'CHEQUE';
          else if (upMethod === 'OTHER') mappedMethod = 'OTHER';

          const summaryLabel = itemLabels.slice(0, 3).join(', ');
          const dueRecord = await tx.financeDue.create({
            data: {
              company_id: user.company_id,
              project_id: effectiveProjectId,
              vendor_id: resolvedVendor.id,
              purchase_order_id: existingGrn.po_id,
              title: `${entryCode} · ${summaryLabel.slice(0, 75)}`,
              party_name: resolvedVendor.name,
              party_phone: resolvedVendor.phone || null,
              party_type: 'VENDOR',
              due_type: 'VENDOR_PURCHASE',
              total_amount: totalAcceptedAmount,
              paid_amount: paidNow,
              remaining_amount: remaining,
              due_date: dueDate ? new Date(dueDate) : null,
              status: dueStatus as any,
              notes: challanNumber?.trim()
                ? `Challan #${challanNumber.trim()}${remarks?.trim() ? ` — ${remarks.trim()}` : ''}`
                : remarks?.trim() || `Direct material entry ${entryCode}`,
              created_by: user.sub,
            },
          });

          if (paidNow > 0) {
            await Promise.all([
              tx.duePayment.create({
                data: {
                  due_id: dueRecord.id,
                  company_id: user.company_id,
                  amount: paidNow,
                  payment_date: deliveryTimestamp,
                  payment_method: mappedMethod,
                  reference: challanNumber?.trim() || entryCode,
                  notes: `Updated payment for material entry ${entryCode}`,
                  created_by: user.sub,
                },
              }),
              tx.cashbook.create({
                data: {
                  company_id: user.company_id,
                  project_id: effectiveProjectId,
                  vendor_id: resolvedVendor.id,
                  recorded_by: user.sub,
                  type: 'DEBIT',
                  amount: paidNow,
                  category: 'Materials',
                  description: `Materials: ${summaryLabel.slice(0, 65)} (${resolvedVendor.name})`,
                  reference: challanNumber?.trim() || entryCode,
                  date: resolvedDateOnly,
                },
              }),
            ]);
          }
        }

        return { grn, po, vendor: resolvedVendor, totalAcceptedAmount };
      }, { maxWait: 10000, timeout: 30000 });

      await syncProjectFinancialSnapshots(effectiveProjectId);
      return NextResponse.json({ success: true, ...updatedResult });
    }

    if (action === 'DELETE_MATERIAL_ENTRY') {
      const { grnId, projectId } = payload;
      if (!grnId) {
        return NextResponse.json({ error: 'grnId is required' }, { status: 400 });
      }

      const existingGrn = await prisma.goodsReceiptNote.findUnique({
        where: { id: grnId },
        include: {
          items: true,
          purchase_order: true,
        },
      });
      if (!existingGrn) {
        return NextResponse.json({ error: 'Material entry not found' }, { status: 404 });
      }

      const affectedProjectId = existingGrn.purchase_order?.project_id || projectId;

      await prisma.$transaction(async (tx) => {
        // 1. Rollback accepted inventory counts cleanly
        for (const item of existingGrn.items) {
          let accepted = 0;
          if (existingGrn.quality_status !== 'REJECTED') {
            const rej = (Number(item.rejected_qty) || 0) + (Number(item.damaged_qty) || 0);
            accepted = existingGrn.quality_status === 'PARTIAL'
              ? Math.max(0, (Number(item.received_qty) || 0) - rej)
              : (Number(item.received_qty) || 0);
          }
          if (accepted > 0) {
            const invItem = await tx.inventoryItem.findFirst({
              where: { site_id: existingGrn.site_id, material_id: item.material_id },
            });
            if (invItem) {
              const nextQty = Math.max(0, (invItem.quantity || 0) - accepted);
              await tx.inventoryItem.update({
                where: { id: invItem.id },
                data: { quantity: nextQty },
              });
              await tx.inventoryTransaction.create({
                data: {
                  item_id: invItem.id,
                  type: 'ADJUST',
                  quantity: accepted,
                  user_id: user.sub,
                  notes: `Reverted deleted material entry ${existingGrn.purchase_order?.po_number || grnId}`,
                },
              });
            }
          }
        }

        // 2. Delete GRN Bill attachments
        await tx.attachment.deleteMany({
          where: { entity_type: 'GRN', entity_id: grnId },
        });

        // 3. Remove linked FinanceDue, DuePayments, Cashbook entries & PO cleanly
        const linkedDues = await tx.financeDue.findMany({
          where: { purchase_order_id: existingGrn.po_id },
        });
        for (const due of linkedDues) {
          const refCandidates = [
            `DUE-PAY-${due.id.slice(-6)}`,
            existingGrn.purchase_order?.po_number || '',
          ].filter(Boolean);

          const poNum = existingGrn.purchase_order?.po_number;
          await tx.cashbook.deleteMany({
            where: {
              project_id: due.project_id || undefined,
              type: 'DEBIT',
              OR: [
                ...(poNum ? [{ reference: poNum }, { description: { contains: poNum } }] : []),
                { reference: { in: refCandidates } },
                { description: { contains: due.title } },
              ],
            },
          });
        }

        await tx.financeDue.deleteMany({
          where: { purchase_order_id: existingGrn.po_id },
        });

        await tx.goodsReceiptNote.delete({ where: { id: grnId } });

        const remainingGrns = await tx.goodsReceiptNote.count({
          where: { po_id: existingGrn.po_id },
        });
        if (remainingGrns === 0) {
          await tx.purchaseOrder.delete({ where: { id: existingGrn.po_id } });
        }
      }, { maxWait: 10000, timeout: 30000 });

      await syncProjectFinancialSnapshots(affectedProjectId);
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (error: any) {
    console.error('Purchase Actions API Error:', error);
    const safeMsg = String(error?.message || 'Unable to process material action.')
      .replace(/prisma|invocation|postgres(ql)?:|database_url/gi, 'server')
      .slice(0, 300);
    return NextResponse.json({ success: false, error: safeMsg }, { status: 400 });
  }
});
