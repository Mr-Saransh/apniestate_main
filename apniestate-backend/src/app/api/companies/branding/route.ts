import { NextRequest } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import { prisma } from "@/lib/prisma";
import { ok, badRequest, serverError } from "@/lib/response";

const BRANDING_KEY = "QUOTATION_BRANDING";

export interface QuotationBranding {
  companyName: string;
  tagline: string;
  gstin: string;
  pan: string;
  phone: string;
  email: string;
  website: string;
  address: string;
  logoUrl: string;
  accentColor: string;
  signatureUrl: string;
  signatoryName: string;
  signatoryTitle: string;
  defaultTerms: string;
}

export const GET = withAuth(async (_req: NextRequest, user) => {
  try {
    const dbUser = await prisma.user.findUnique({
      where: { id: user.sub },
      select: { name: true },
    });
    const fallbackSignatory = dbUser?.name || "Authorized Signatory";

    if (!user.company_id) {
      return ok({
        companyName: "Your Company Name",
        tagline: "Civil Contractors, Engineers & Developers",
        gstin: "",
        pan: "",
        phone: "",
        email: "",
        website: "",
        address: "",
        logoUrl: "",
        accentColor: "#0F172A",
        signatureUrl: "",
        signatoryName: fallbackSignatory,
        signatoryTitle: "Director / Proprietor",
        defaultTerms:
          "1. All rates are based on prevailing Standard Schedule of Rates (SOR).\n2. Payment Terms: 40% mobilization advance, 50% on running RA bills, 10% on completion.\n3. GST @ 18% extra as applicable.\n4. Validity: 15 days from date of quotation.",
      });
    }

    const [company, setting] = await Promise.all([
      prisma.company.findUnique({
        where: { id: user.company_id },
        select: { name: true },
      }),
      prisma.companySetting.findUnique({
        where: {
          company_id_key: {
            company_id: user.company_id,
            key: BRANDING_KEY,
          },
        },
      }),
    ]);

    const defaults: QuotationBranding = {
      companyName: company?.name || "Your Company Name",
      tagline: "Engineers, Builders & Civil Contractors",
      gstin: "",
      pan: "",
      phone: "",
      email: "",
      website: "",
      address: "",
      logoUrl: "",
      accentColor: "#0F172A",
      signatureUrl: "",
      signatoryName: fallbackSignatory,
      signatoryTitle: "Authorized Signatory",
      defaultTerms:
        "1. Rates align with prevailing CPWD/State SOR benchmarks unless specified otherwise.\n2. Payment Terms: 40% advance with work order, 50% running bill, 10% on final handover.\n3. Applicable GST extra at prevailing statutory rate.\n4. Quotation valid for 15 days from issue date.",
    };

    if (!setting?.value) {
      return ok(defaults);
    }

    try {
      const parsed = JSON.parse(setting.value);
      return ok({ ...defaults, ...parsed });
    } catch {
      return ok(defaults);
    }
  } catch (err: any) {
    console.error("Company branding GET error:", err);
    return serverError(err.message);
  }
});

export const PUT = withAuth(async (req: NextRequest, user) => {
  try {
    if (!user.company_id) {
      return badRequest("Company context required to save branding.");
    }

    const body = await req.json();
    const cleaned: Partial<QuotationBranding> = {
      companyName: String(body.companyName || "").trim(),
      tagline: String(body.tagline || "").trim(),
      gstin: String(body.gstin || "").trim().toUpperCase(),
      pan: String(body.pan || "").trim().toUpperCase(),
      phone: String(body.phone || "").trim(),
      email: String(body.email || "").trim(),
      website: String(body.website || "").trim(),
      address: String(body.address || "").trim(),
      logoUrl: String(body.logoUrl || "").trim(),
      accentColor: String(body.accentColor || "#0F172A").trim(),
      signatureUrl: String(body.signatureUrl || "").trim(),
      signatoryName: String(body.signatoryName || "").trim(),
      signatoryTitle: String(body.signatoryTitle || "").trim(),
      defaultTerms: String(body.defaultTerms || "").trim(),
    };

    await prisma.companySetting.upsert({
      where: {
        company_id_key: {
          company_id: user.company_id,
          key: BRANDING_KEY,
        },
      },
      create: {
        company_id: user.company_id,
        key: BRANDING_KEY,
        value: JSON.stringify(cleaned),
        description: "Company letterhead branding & authorized e-signature for SOR quotations",
      },
      update: {
        value: JSON.stringify(cleaned),
      },
    });

    return ok(cleaned, "Company label & e-signature saved");
  } catch (err: any) {
    console.error("Company branding PUT error:", err);
    return serverError(err.message);
  }
});
