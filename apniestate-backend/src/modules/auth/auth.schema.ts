import { z } from "zod";

export const LoginSchema = z.object({
  identifier: z.string().min(1, "Username or email is required"),
  password: z.string().optional(),
  otp: z.string().optional(),
}).refine(data => data.password || data.otp, {
  message: "Either password or OTP is required",
  path: ["password"],
});

export type LoginInput = z.infer<typeof LoginSchema>;

export const SignupSchema = z.object({
  email: z.string().trim().toLowerCase().email("Please provide a valid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
  otp: z.string().min(6, "OTP is required"),
});

export type SignupInput = z.infer<typeof SignupSchema>;

export const SendOtpSchema = z.object({
  email: z.string().trim().toLowerCase().email("Please provide a valid email address"),
  type: z.enum(["signup", "login", "invitation"]).optional(),
});

export type SendOtpInput = z.infer<typeof SendOtpSchema>;

export const ForgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email("Please provide a valid email address"),
});

export type ForgotPasswordInput = z.infer<typeof ForgotPasswordSchema>;

export const VerifyResetOtpSchema = z.object({
  email: z.string().trim().toLowerCase().email("Please provide a valid email address"),
  otp: z.string().trim().regex(/^\d{6}$/, "Please enter the 6-digit verification code"),
});

export type VerifyResetOtpInput = z.infer<typeof VerifyResetOtpSchema>;

const ResetNewPasswordField = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(72, "Password must be 72 characters or fewer")
  .refine((val) => /[A-Za-z]/.test(val) && /\d/.test(val), {
    message: "Password must contain at least one letter and one number",
  });

export const ResetPasswordSchema = z.union([
  z.object({
    resetToken: z.string().min(1, "Reset session token is required"),
    newPassword: ResetNewPasswordField,
  }),
  z.object({
    email: z.string().trim().toLowerCase().email("Please provide a valid email address"),
    otp: z.string().trim().regex(/^\d{6}$/, "Please enter the 6-digit verification code"),
    newPassword: ResetNewPasswordField,
  }),
]);

export type ResetPasswordInput = z.infer<typeof ResetPasswordSchema>;

