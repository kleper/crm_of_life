"use client";

import { useState } from "react";
import Link from "next/link";
import { requestPasswordResetAction } from "@/features/password-reset/actions";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";

export default function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccessMessage("");
    setLoading(true);

    try {
      const result = await requestPasswordResetAction(email);
      if (!result.success) {
        setError(result.error || "No se pudo procesar la solicitud.");
      } else {
        setSuccessMessage(
          result.message ||
            "Si existe una cuenta asociada a este correo, recibirás un enlace de recuperación en los próximos minutos."
        );
      }
    } catch {
      setError("Ocurrió un error inesperado. Intenta de nuevo.");
    } finally {
      setLoading(false);
    }
  };

  if (successMessage) {
    return (
      <div className="space-y-5">
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-4 text-sm font-medium leading-relaxed">
          {successMessage}
        </div>
        <p className="text-xs text-slate-500">
          Revisa también tu carpeta de spam o correo no deseado. El enlace tendrá validez durante 60 minutos.
        </p>
        <Link href="/login" className="block">
          <Button type="button" variant="secondary" fullWidth>
            Volver a iniciar sesión
          </Button>
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 text-sm font-medium">
          {error}
        </div>
      )}

      <Input
        label="Correo electrónico"
        name="email"
        type="email"
        required
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="tu@email.com"
      />

      <Button type="submit" fullWidth size="lg" disabled={loading}>
        {loading ? "Enviando enlace..." : "Enviar enlace de recuperación"}
      </Button>

      <div className="pt-2 text-center">
        <Link
          href="/login"
          className="text-sm font-medium text-indigo-600 hover:text-indigo-700 hover:underline"
        >
          &larr; Volver a iniciar sesión
        </Link>
      </div>
    </form>
  );
}
