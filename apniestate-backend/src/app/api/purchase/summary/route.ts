import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withAuth } from '@/middleware/auth.middleware';
import { calculateProjectCategorySpending } from '@/modules/budgets/budgets.service';
import { assertProjectAccess, isDailyFinanceRole, isOrgFinanceRole } from '@/modules/finance/expense-auth';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const GET = withAuth(async (request: Request, user: any) => {
  try {

    const { searchParams } = new URL(request.url);
    const projectId = searchParams.get('project_id');

    if (!projectId) {
      return NextResponse.json({ error: 'project_id is required' }, { status: 400 });
    }

    const access = await assertProjectAccess(user, projectId);
    if (!access.ok) {
      return NextResponse.json({ error: access.error }, { status: access.status });
    }
    const canSeeFinance = isOrgFinanceRole(user.role);
    
    console.log(`[API /purchase/summary] Fetching for projectId: ${projectId}`);

    // BOQ / Quantity of Materials Items
    const boqs = await prisma.bOQ.findMany({
      where: { project_id: projectId },
      include: {
        categories: {
          orderBy: { created_at: 'asc' },
          include: {
            items: {
              include: { material: true }
            }
          }
        }
      },
      orderBy: { version: 'desc' },
      take: 1
    });

    // We need to find sites for this project
    const sites = await prisma.site.findMany({ where: { project_id: projectId }, select: { id: true } });
    const siteIds = sites.map(s => s.id);

    // Purchase Orders (Orders Tab)
    const orders = await prisma.purchaseOrder.findMany({
      where: { OR: [{ project_id: projectId }, { site_id: { in: siteIds } }] },
      include: { vendor: true, items: { include: { material: true } } },
      orderBy: { created_at: 'desc' },
    });

    // Received (GRN)
    const grns = await prisma.goodsReceiptNote.findMany({
      where: { site_id: { in: siteIds } },
      include: {
        purchase_order: { include: { vendor: true, items: true } },
        items: { include: { material: true } }
      },
      orderBy: { created_at: 'desc' }
    });

    // Consumption History (Real DPR / Site Usage)
    const dbConsumption = await prisma.materialConsumption.findMany({
      where: { site_id: { in: siteIds } },
      include: { material: true },
      orderBy: { date: 'desc' }
    });

    // Centralized Calculation Maps (Points 3, 5, 6)
    const materialOrderedMap = new Map<string, number>();
    const materialWeightedRateMap = new Map<string, { totalCost: number; totalQty: number }>();
    const materialAcceptedMap = new Map<string, number>();
    const materialRejectedMap = new Map<string, number>();
    const materialConsumedMap = new Map<string, number>();

    // 1. Process active Purchase Orders
    orders.forEach(o => {
      if (['CANCELLED', 'REJECTED'].includes(o.status)) return;
      o.items.forEach(i => {
        const matName = (i.material?.name || '').trim().toLowerCase();
        const matId = i.material_id;
        const qty = Number(i.quantity) || 0;
        const unitPrice = Number(i.unit_price) || 0;

        if (matName) {
          materialOrderedMap.set(matName, (materialOrderedMap.get(matName) || 0) + qty);
          const existingRate = materialWeightedRateMap.get(matName) || { totalCost: 0, totalQty: 0 };
          materialWeightedRateMap.set(matName, {
            totalCost: existingRate.totalCost + (qty * unitPrice),
            totalQty: existingRate.totalQty + qty
          });
        }
        if (matId) {
          materialOrderedMap.set(matId, (materialOrderedMap.get(matId) || 0) + qty);
          const existingRate = materialWeightedRateMap.get(matId) || { totalCost: 0, totalQty: 0 };
          materialWeightedRateMap.set(matId, {
            totalCost: existingRate.totalCost + (qty * unitPrice),
            totalQty: existingRate.totalQty + qty
          });
        }
      });
    });

    // 2. Process GRNs (Accepted vs Rejected receipts)
    grns.forEach(g => {
      g.items.forEach(gi => {
        const matName = (gi.material?.name || '').trim().toLowerCase();
        const matId = gi.material_id;
        const parsedReceived = Number(gi.received_qty) || 0;
        let accepted = 0;
        let rejected = 0;

        if (g.quality_status === 'REJECTED') {
          accepted = 0;
          rejected = parsedReceived;
        } else if (g.quality_status === 'PARTIAL') {
          rejected = (Number(gi.rejected_qty) || 0) + (Number(gi.damaged_qty) || 0);
          accepted = Math.max(0, parsedReceived - rejected);
        } else {
          accepted = parsedReceived;
          rejected = 0;
        }

        if (matName) {
          materialAcceptedMap.set(matName, (materialAcceptedMap.get(matName) || 0) + accepted);
          materialRejectedMap.set(matName, (materialRejectedMap.get(matName) || 0) + rejected);
        }
        if (matId) {
          materialAcceptedMap.set(matId, (materialAcceptedMap.get(matId) || 0) + accepted);
          materialRejectedMap.set(matId, (materialRejectedMap.get(matId) || 0) + rejected);
        }
      });
    });

    // 3. Process site material consumptions
    dbConsumption.forEach(c => {
      const matName = (c.material?.name || '').trim().toLowerCase();
      const matId = c.material_id;
      const qty = Number(c.quantity) || 0;
      if (matName) {
        materialConsumedMap.set(matName, (materialConsumedMap.get(matName) || 0) + qty);
      }
      if (matId) {
        materialConsumedMap.set(matId, (materialConsumedMap.get(matId) || 0) + qty);
      }
    });

    const formatBOQItem = (i: any, categoryName: string) => {
      const matName = (i.material?.name || i.description || '').trim().toLowerCase();
      const plannedQty = Number(i.quantity) || 0;
      const plannedRate = Number(i.total_rate) || Number(i.material_rate) || 0;

      const ordQty = materialOrderedMap.get(matName) || (i.material_id ? materialOrderedMap.get(i.material_id) : 0) || 0;
      const accRecQty = materialAcceptedMap.get(matName) || (i.material_id ? materialAcceptedMap.get(i.material_id) : 0) || 0;
      const rejQty = materialRejectedMap.get(matName) || (i.material_id ? materialRejectedMap.get(i.material_id) : 0) || 0;
      const consumedLogQty = materialConsumedMap.get(matName) || (i.material_id ? materialConsumedMap.get(i.material_id) : 0) || 0;
      const realConsumed = Math.max(Number(i.used_quantity) || 0, consumedLogQty);

      // Remaining to Procure = max(planned - (ordered - rejected), 0)
      const remainingToProcure = Math.max(0, plannedQty - Math.max(0, ordQty - rejQty));
      // Remaining available for consumption = planned - consumed
      const remainingToConsume = Math.max(0, plannedQty - realConsumed);

      // Actual Purchase Rate (Weighted Average) vs Baseline Planned Rate (Point 5)
      const rateInfo = materialWeightedRateMap.get(matName) || (i.material_id ? materialWeightedRateMap.get(i.material_id) : null);
      let actualPurchaseRate = 0;
      let rateVariance = 0;
      let rateVariancePercent = 0;

      if (rateInfo && rateInfo.totalQty > 0) {
        actualPurchaseRate = Math.round((rateInfo.totalCost / rateInfo.totalQty) * 100) / 100;
        rateVariance = Math.round((actualPurchaseRate - plannedRate) * 100) / 100;
        rateVariancePercent = plannedRate > 0 ? Math.round(((actualPurchaseRate - plannedRate) / plannedRate) * 1000) / 10 : 0;
      }

      return {
        id: i.id,
        name: i.material?.name || i.description,
        unit: i.unit,
        planned: plannedQty,
        used: realConsumed,
        consumed: realConsumed,
        ordered: ordQty,
        received: accRecQty,
        acceptedReceived: accRecQty,
        rejected: rejQty,
        remaining: remainingToProcure,
        remainingToProcure,
        remainingToConsume,
        rate: plannedRate, // Baseline Planned / BOQ Rate (preserved!)
        actualPurchaseRate,
        rateVariance,
        rateVariancePercent,
        amount: i.total_amount || (plannedQty * plannedRate),
        remarks: i.remarks || null,
        code: i.code || null,
        category: categoryName
      };
    };

    const boqCategories = boqs.length > 0
      ? boqs[0].categories.map(c => ({
          id: c.id,
          name: c.name,
          items: c.items.map(i => formatBOQItem(i, c.name))
        }))
      : [];

    const boqItems = boqs.length > 0 
      ? boqs[0].categories.flatMap(c => c.items.map(i => formatBOQItem(i, c.name)))
      : [];

    console.log(`[API /purchase/summary] Found ${boqs.length} BOQs. boqItems:`, boqItems.length, 'categories:', boqCategories.length);

    // Material Requests (Point 8: Requested, Approved, Ordered)
    const requests = await prisma.materialRequest.findMany({
      where: { site_id: { in: siteIds } },
      include: { material: true },
      orderBy: { created_at: 'desc' },
    });

    const formattedRequests = requests.map(r => {
      const requestedQty = Number(r.quantity) || 0;
      const approvedQty = r.approved_quantity !== null && r.approved_quantity !== undefined ? Number(r.approved_quantity) : requestedQty;
      const orderedQty = r.ordered_quantity !== null && r.ordered_quantity !== undefined ? Number(r.ordered_quantity) : (r.status === 'ORDERED' ? approvedQty : 0);
      const isLocked = r.status === 'ORDERED' || r.status === 'COMPLETED';

      return {
        id: r.id,
        name: r.material.name,
        stage: r.status, // "DRAFT", "PENDING_APPROVAL", "QUOTATION", "ORDERED", "APPROVED"
        qty: `${requestedQty} ${r.material.unit}`,
        quantity: requestedQty, // Historical site requested quantity (immutable)
        requestedQuantity: requestedQty,
        approvedQuantity: approvedQty,
        orderedQuantity: orderedQty,
        isLocked,
        unit: r.material.unit,
        date: new Date(r.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
        createdAt: r.created_at.toISOString(),
        priority: r.priority,
        notes: r.notes
      };
    });

    const formattedOrders = orders.map(o => {
      let meta: any = null;
      if (o.notes) {
        try {
          if (o.notes.startsWith('{')) {
            meta = JSON.parse(o.notes);
          }
        } catch {}
      }

      let totalQuotedAmount = 0;
      let totalBoughtAmount = 0;

      const items = o.items.map(i => {
        const received = i.received_quantity || 0;
        const pending = Math.max(0, i.quantity - received);

        const varianceInfo = meta?.priceVariances?.find((v: any) =>
          v.materialName?.trim().toLowerCase() === i.material.name?.trim().toLowerCase()
        );
        const quotedPrice = varianceInfo?.quotedRate !== undefined ? Number(varianceInfo.quotedRate) : i.unit_price;
        const priceVariance = (i.unit_price - quotedPrice);

        totalQuotedAmount += (quotedPrice * i.quantity);
        totalBoughtAmount += (i.unit_price * i.quantity);

        return {
          id: i.id,
          materialId: i.material_id,
          materialName: i.material.name,
          unit: i.material.unit,
          orderedQty: i.quantity,
          receivedQty: received,
          pendingQty: pending,
          unitPrice: i.unit_price,
          quotedPrice: quotedPrice,
          priceVariance: priceVariance
        };
      });

      const pendingItems = items.filter(i => i.pendingQty > 0);
      const isDelivered = o.status === 'DELIVERED' || (items.length > 0 && pendingItems.length === 0);

      return {
        id: o.id,
        poNumber: o.po_number,
        name: o.items.length > 0 ? `${o.items[0].material.name} — ${o.items[0].quantity} ${o.items[0].material.unit}${o.items.length > 1 ? ` +${o.items.length - 1} more` : ''}` : o.po_number,
        vendor: o.vendor.name,
        amount: `₹${o.total_amount.toLocaleString()}`,
        numericAmount: o.total_amount,
        status: isDelivered ? 'DELIVERED' : o.status,
        date: new Date(o.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
        createdAt: o.created_at.toISOString(),
        deliveryDate: o.delivery_date ? o.delivery_date.toISOString() : null,
        eta: o.delivery_date ? new Date(o.delivery_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : 'Pending',
        items,
        pendingItemsCount: pendingItems.length,
        quotationId: meta?.quotationId || null,
        totalQuotedAmount: totalQuotedAmount > 0 ? totalQuotedAmount : o.total_amount,
        totalNegotiatedSavings: totalQuotedAmount > 0 ? (totalQuotedAmount - totalBoughtAmount) : 0,
        notes: meta?.userNotes || o.notes || ''
      };
    });

    // Vendors (Connected with Material Entries & Finance Dues)
    const [vendors, projectDues, materialBudgets, companyMaterials, categorySpending] = await Promise.all([
      prisma.vendor.findMany({
        where: { company_id: user.company_id },
        include: {
          purchase_orders: {
            where: { project_id: projectId, status: { notIn: ['CANCELLED', 'REJECTED'] } },
          },
          invoices: true,
          payments: true,
        },
      }),
      prisma.financeDue.findMany({
        where: {
          company_id: user.company_id || undefined,
          project_id: projectId,
          due_type: 'VENDOR_PURCHASE',
        },
        include: { payments: { orderBy: { payment_date: 'desc' } } },
      }),
      prisma.budget.findMany({
        where: {
          project_id: projectId,
          category: { in: ['MATERIALS', 'MATERIAL'] as any },
        },
      }),
      prisma.material.findMany({
        where: { company_id: user.company_id || undefined },
        orderBy: { name: 'asc' },
        select: { id: true, name: true, unit: true, category: true, preferred_vendor_id: true },
      }),
      calculateProjectCategorySpending(projectId),
    ]);

    const dueByPoId = new Map<string, typeof projectDues[0]>();
    const dueStatsByVendorId = new Map<string, { total: number; paid: number; remaining: number }>();
    projectDues.forEach((d) => {
      if (d.purchase_order_id) {
        dueByPoId.set(d.purchase_order_id, d);
      }
      if (d.vendor_id) {
        const cur = dueStatsByVendorId.get(d.vendor_id) || { total: 0, paid: 0, remaining: 0 };
        cur.total += Number(d.total_amount) || 0;
        cur.paid += Number(d.paid_amount) || 0;
        cur.remaining += Number(d.remaining_amount) || 0;
        dueStatsByVendorId.set(d.vendor_id, cur);
      }
    });

    const formattedVendors = vendors.map(v => {
      const legacyDue = v.invoices.reduce((sum, i) => sum + i.total, 0) - v.payments.reduce((sum, p) => sum + p.amount, 0);
      const fd = dueStatsByVendorId.get(v.id);
      const dueVal = Math.max(0, (fd?.remaining || 0) + Math.max(0, legacyDue));
      const totalPurchased = fd?.total || v.purchase_orders.reduce((sum, po) => sum + (Number(po.total_amount) || 0), 0);
      return {
        id: v.id,
        name: v.name,
        category: v.category || 'General',
        phone: v.phone || null,
        gst: v.gst_number ? `GST: ${v.gst_number}` : 'No GST',
        orders: v.purchase_orders.length,
        totalPurchased,
        paidAmount: fd?.paid || 0,
        dueAmount: dueVal,
        due: `₹${dueVal.toLocaleString('en-IN')}`,
      };
    });

    const attachments = await prisma.attachment.findMany({
      where: { entity_type: 'GRN', entity_id: { in: grns.map(g => g.id) }, category: 'Bill' }
    });

    // Latest rates per material from recent POs for quick autocomplete
    const lastRateByMaterialId = new Map<string, { rate: number; vendorId: string }>();
    orders.forEach((o) => {
      (o.items || []).forEach((it) => {
        if (!lastRateByMaterialId.has(it.material_id) && it.unit_price > 0) {
          lastRateByMaterialId.set(it.material_id, {
            rate: it.unit_price,
            vendorId: o.vendor_id,
          });
        }
      });
    });

    const formattedGrns = grns.map(g => {
      const bill = attachments.find(a => a.entity_id === g.id);
      const linkedDue = dueByPoId.get(g.po_id);

      let poMeta: any = null;
      if (g.purchase_order.notes && g.purchase_order.notes.startsWith('{')) {
        try {
          poMeta = JSON.parse(g.purchase_order.notes);
        } catch {}
      }

      let deliveryTime = '';
      let deliverySpeed = 'ON_TIME';
      let challanNumber = poMeta?.challanNumber || '';
      if (g.date) {
        deliveryTime = new Date(g.date).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
      }
      if (g.remarks) {
        const timeMatch = g.remarks.match(/\[Time:\s*([^\]]+)\]/i);
        if (timeMatch) deliveryTime = timeMatch[1].trim();

        const speedMatch = g.remarks.match(/\[Speed:\s*([^\]]+)\]/i);
        if (speedMatch) deliverySpeed = speedMatch[1].trim();

        const challanMatch = g.remarks.match(/\[Challan:\s*([^\]]+)\]/i);
        if (!challanNumber && challanMatch) challanNumber = challanMatch[1].trim();
      }

      const fullItems = g.items.map(i => {
        const poItem = g.purchase_order.items.find(po => po.material_id === i.material_id);
        const price = poItem?.unit_price || 0;
        const acceptedQty = g.quality_status === 'REJECTED'
          ? 0
          : g.quality_status === 'PARTIAL'
            ? Math.max(0, i.received_qty - ((i.rejected_qty || 0) + (i.damaged_qty || 0)))
            : i.received_qty;
        const itemTotal =
          g.quality_status === 'REJECTED'
            ? 0
            : acceptedQty === i.received_qty && poItem?.total !== undefined
            ? Number(poItem.total) || 0
            : Math.round((price * acceptedQty) * 100) / 100;
        return {
          materialId: i.material_id,
          name: i.material.name,
          qty: i.received_qty,
          acceptedQty,
          unit: i.material.unit,
          price,
          total: itemTotal,
        };
      });

      const computedTotal = Number(g.purchase_order.total_amount) || fullItems.reduce((s, it) => s + it.total, 0);
      const paidAmount = linkedDue ? Number(linkedDue.paid_amount) || 0 : 0;
      const remainingDue = linkedDue ? Number(linkedDue.remaining_amount) || 0 : 0;
      const paymentStatus = linkedDue
        ? linkedDue.status
        : (g.quality_status === 'REJECTED' ? 'CANCELLED' : 'RECORDED');

      return {
        id: g.id,
        poId: g.po_id,
        poNumber: g.purchase_order.po_number,
        entryType: poMeta?.entryType || 'PO_GRN',
        challanNumber,
        name: g.items.length > 0 ? `${g.items[0].material.name} — ${g.items[0].received_qty} ${g.items[0].material.unit}${g.items.length > 1 ? ` +${g.items.length - 1} more` : ''}` : 'Material Entry',
        vendor: g.purchase_order.vendor.name,
        vendorId: g.purchase_order.vendor.id,
        vendorPhone: g.purchase_order.vendor.phone || null,
        amount: `₹${computedTotal.toLocaleString('en-IN')}`,
        totalAmount: computedTotal,
        paidAmount,
        remainingDue,
        paymentMode: poMeta?.paymentMode || (remainingDue <= 0.01 ? 'PAID' : paidAmount > 0 ? 'PARTIAL' : 'CREDIT'),
        paymentMethod: poMeta?.paymentMethod || 'UPI',
        paymentStatus,
        dueId: linkedDue?.id || null,
        received: new Date(g.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
        deliveryDateRaw: (g.purchase_order.delivery_date || g.date || g.created_at).toISOString().slice(0, 10),
        receivedAt: (g.date || g.created_at).toISOString(),
        receivedTime: deliveryTime,
        deliverySpeed,
        remarks: poMeta?.userNotes || g.remarks,
        quality: g.quality_status, // GOOD, REJECTED, PARTIAL
        billUrl: bill?.secure_url || null,
        fullItems,
      };
    });

    const totalMaterialsBudgetAllocated = materialBudgets.reduce((s, b) => s + (Number(b.allocated) || 0), 0);
    const totalMaterialsBudgetSpent = categorySpending.MATERIALS || 0;
    const materialsStats = {
      totalPurchased: formattedGrns.reduce((s, g) => s + (g.totalAmount || 0), 0),
      totalPaid: projectDues.reduce((s, d) => s + (Number(d.paid_amount) || 0), 0),
      totalDue: projectDues.reduce((s, d) => s + (Number(d.remaining_amount) || 0), 0),
      entriesCount: formattedGrns.length,
    };
    const materialsCatalog = companyMaterials.map(m => {
      const rateHint = lastRateByMaterialId.get(m.id);
      return {
        id: m.id,
        name: m.name,
        unit: m.unit,
        category: m.category || 'General',
        lastRate: rateHint?.rate || 0,
        lastVendorId: rateHint?.vendorId || m.preferred_vendor_id || null,
      };
    });

    // Quotations with full vendor quote details
    const dbQuotations = await prisma.quotation.findMany({
      where: { rfq: { project_id: projectId } },
      include: { vendor: true, items: { include: { material: true } } },
      orderBy: { created_at: 'desc' }
    });
    const formattedQuotations = dbQuotations.map(q => {
      const firstItem = q.items[0];
      return {
        id: q.id,
        vendorId: q.vendor_id,
        vendor: q.vendor.name,
        vendorPhone: q.vendor.phone,
        material: firstItem ? firstItem.material.name : 'Multiple Items',
        rate: `₹${firstItem ? firstItem.rate.toLocaleString() : 0}`,
        numericRate: firstItem ? firstItem.rate : 0,
        quantity: firstItem ? firstItem.quantity : 0,
        unit: firstItem?.material?.unit || 'units',
        total: `₹${q.total_amount.toLocaleString()}`,
        numericTotal: q.total_amount,
        deliveryTime: q.delivery_time || '7 Days',
        status: q.status,
        date: new Date(q.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
        items: q.items.map(it => ({
          materialId: it.material_id,
          materialName: it.material.name,
          quantity: it.quantity,
          rate: it.rate,
          unit: it.material.unit
        }))
      };
    });

    // Inventory
    const dbInventory = await prisma.inventoryItem.findMany({
      where: { site_id: { in: siteIds } },
      include: { material: true }
    });
    const formattedInventory = dbInventory.map(i => ({
      id: i.id,
      material: i.material.name,
      stock: `${i.quantity} ${i.material.unit}`,
      availableQuantity: i.quantity,
      unit: i.material.unit,
      reorderLevel: `${i.min_quantity || 0} ${i.material.unit}`
    }));


    const formattedConsumption = dbConsumption.map(c => ({
      id: c.id,
      material: c.material.name,
      qty: `${c.quantity} ${c.material.unit}`,
      date: new Date(c.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
      dateRaw: c.date.toISOString(),
      time: new Date(c.date).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    }));

    const canAttachEntryAmounts = isDailyFinanceRole(user.role);

    const safeReceived = canAttachEntryAmounts
      ? formattedGrns
      : formattedGrns.map((g) => ({
          ...g,
          amount: null,
          totalAmount: null,
          paidAmount: null,
          remainingDue: null,
          paymentStatus: g.quality === 'REJECTED' ? 'REJECTED' : 'LOGGED',
          dueId: null,
          fullItems: g.fullItems.map((it) => ({
            ...it,
            price: null,
            total: null,
          })),
        }));

    const safeOrders = canSeeFinance
      ? formattedOrders
      : formattedOrders.map((o) => ({
          ...o,
          amount: null,
          numericAmount: null,
          totalQuotedAmount: null,
          totalNegotiatedSavings: null,
          items: o.items.map((it) => ({
            ...it,
            unitPrice: null,
            quotedPrice: null,
            priceVariance: null,
          })),
        }));

    const safeVendors = canSeeFinance
      ? formattedVendors
      : formattedVendors.map((v) => ({
          ...v,
          gst: v.gst,
          totalPurchased: null,
          paidAmount: null,
          dueAmount: null,
          due: null,
        }));

    const safeCatalog = canAttachEntryAmounts
      ? materialsCatalog
      : materialsCatalog.map((c) => ({ ...c, lastRate: 0 }));

    return NextResponse.json({
      financeRestricted: !canSeeFinance,
      boq_items: canSeeFinance ? boqItems : [],
      boq_categories: canSeeFinance ? boqCategories : [],
      material_requests: formattedRequests,
      orders: safeOrders,
      vendors: safeVendors,
      received: safeReceived,
      quotations: canSeeFinance ? formattedQuotations : [],
      inventory: formattedInventory,
      consumption_logs: formattedConsumption,
      materials_budget: canSeeFinance
        ? {
            allocated: totalMaterialsBudgetAllocated,
            spent: totalMaterialsBudgetSpent,
            remaining: totalMaterialsBudgetAllocated - totalMaterialsBudgetSpent,
            utilization:
              totalMaterialsBudgetAllocated > 0
                ? Math.round((totalMaterialsBudgetSpent / totalMaterialsBudgetAllocated) * 100)
                : 0,
            configured: materialBudgets.length > 0,
          }
        : null,
      materials_stats: canSeeFinance
        ? materialsStats
        : {
            totalPurchased: null,
            totalPaid: null,
            totalDue: null,
            entriesCount: formattedGrns.length,
          },
      materials_catalog: safeCatalog,
    });
  } catch (error: any) {
    console.error('Purchase Summary API Error:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
});
