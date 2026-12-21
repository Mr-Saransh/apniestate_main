// Use a single serialization pass, including for deeply nested ORM results.
function success(data: unknown, message: string, status: number) {
  return new Response(JSON.stringify({ success: true, data, message }, (key, value) =>
    ["password_hash", "token_hash", "otp", "razorpay_signature"].includes(key) ? undefined : value), {
    status, headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" },
  });
}

export const ok = (data: unknown, message = "Success") => success(data, message, 200);
export const created = (data: unknown, message = "Created") => success(data, message, 201);

export const noContent = () => new Response(null, { status: 204 });

export const badRequest = (message: string, details?: unknown) =>
  Response.json(
    { success: false, error: { code: "BAD_REQUEST",
      message: process.env.NODE_ENV === "production" && /prisma|invocation|stack trace|postgres|password_hash|database_url|\n/i.test(message)
        ? "Unable to process this request" : message, details } },
    { status: 400 }
  );

export const unauthorized = (message = "Invalid ID or password") =>
  Response.json(
    { success: false, error: { code: "UNAUTHORIZED", message } },
    { status: 401 }
  );

export const forbidden = (message = "Insufficient permissions") =>
  Response.json(
    { success: false, error: { code: "FORBIDDEN", message } },
    { status: 403 }
  );

export const notFound = (resource = "Resource") =>
  Response.json(
    { success: false, error: { code: "NOT_FOUND", message: `${resource} not found` } },
    { status: 404 }
  );

export const conflict = (message: string) =>
  Response.json(
    { success: false, error: { code: "CONFLICT", message } },
    { status: 409 }
  );

export const serverError = (message = "Internal server error") =>
  Response.json(
    { success: false, error: { code: "SERVER_ERROR", message: process.env.NODE_ENV === "production" ? "Internal server error" : message } },
    { status: 500 }
  );
