import Link from "next/link";
import { validateResetToken } from "@/features/password-reset/queries";
import ResetPasswordForm from "@/features/password-reset/components/ResetPasswordForm";
import { Button } from "@/components/ui/Button";

export default async function ResetPasswordPage(props: {
  searchParams: Promise<{ token?: string }>;
}) {
  const searchParams = await props.searchParams;
  const rawToken = searchParams?.token;
  const validation = await validateResetToken(rawToken);

  const invalidMessages: Record<"missing" | "invalid" | "used" | "expired", string> = {
    missing: "No se encontró un token de recuperación en el enlace.",
    invalid: "El enlace de recuperación no es válido.",
    used: "Este enlace de recuperación ya fue utilizado.",
    expired: "Este enlace de recuperación ha expirado. Solicita uno nuevo.",
  };

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-slate-50">
      <div className="hidden md:flex md:w-1/2 bg-indigo-600 p-12 flex-col justify-between relative overflow-hidden">
        <svg className="absolute inset-0 w-full h-full opacity-10" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <pattern id="gridPattern" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M 40 0 L 0 0 0 40" fill="none" stroke="currentColor" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#gridPattern)" />
          <circle cx="80%" cy="20%" r="150" fill="none" stroke="currentColor" strokeWidth="2" opacity="0.3" />
          <rect x="10%" y="60%" width="300" height="300" fill="none" stroke="currentColor" strokeWidth="2" opacity="0.3" transform="rotate(45 10% 60%)" />
        </svg>

        <div className="relative z-10">
          <h1 className="text-4xl font-black text-white tracking-tight">CRM VIDA</h1>
          <p className="text-indigo-200 mt-4 text-lg font-medium max-w-sm">
            Define una nueva contraseña segura para continuar gestionando tus tareas, contactos y metas.
          </p>
        </div>

        <div className="relative z-10 text-indigo-100 text-sm font-medium">
          El enlace es válido una sola vez y caduca tras 60 minutos.
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center p-6 md:p-12 relative">
        <div className="w-full max-w-md bg-white p-8 border border-slate-200 shadow-xl rounded-none relative z-10">
          <div className="text-left mb-8">
            <div className="md:hidden text-indigo-600 font-black text-2xl tracking-tight mb-6">CRM VIDA</div>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">Restablecer contraseña</h2>
            {validation.valid ? (
              <p className="text-slate-500 mt-2 text-sm sm:text-base">
                {validation.userEmail
                  ? `Ingresa una nueva contraseña para ${validation.userEmail}.`
                  : "Ingresa y confirma tu nueva contraseña."}
              </p>
            ) : (
              <p className="text-slate-500 mt-2 text-sm sm:text-base">
                No pudimos validar tu enlace de recuperación.
              </p>
            )}
          </div>

          {validation.valid && rawToken ? (
            <ResetPasswordForm token={rawToken} />
          ) : (
            <div className="space-y-4">
              <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 text-sm font-medium">
                {validation.valid ? invalidMessages.invalid : invalidMessages[validation.reason]}
              </div>
              <div className="flex flex-col gap-3 pt-2">
                <Link href="/forgot-password" className="block">
                  <Button type="button" fullWidth>
                    Solicitar nuevo enlace
                  </Button>
                </Link>
                <Link href="/login" className="block">
                  <Button type="button" variant="secondary" fullWidth>
                    Volver a iniciar sesión
                  </Button>
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
