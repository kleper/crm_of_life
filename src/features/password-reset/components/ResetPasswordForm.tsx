"use client";

import { useState } from "react";
import Link from "next/link";
import { resetPasswordAction } from "@/features/password-reset/actions";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";

interface ResetPasswordFormProps {
  token: string;
}

export default function ResetPasswordForm({ token }: ResetPasswordFormProps) {
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [completed, setCompleted] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (newPassword.length < 8) {
      setError("La nueva contraseña debe tener al menos 8 caracteres.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("Las contraseñas no coinciden.");
      return;
    }

    setLoading(true);
    try {
      const result = await resetPasswordAction({
        token,
        newPassword,
        confirmPassword,
      });

      if (!result.success) {
        setError(result.error || "No se pudo restablecer la contraseña.");
        return;
      }

      setCompleted(true);
    } catch {
      setError("Ocurrió un error inesperado al guardar tu nueva contraseña.");
    } finally {
      setLoading(false);
    }
  };

  if (completed) {
    return (
      <div className="space-y-5">
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-4 text-sm font-medium">
          Tu contraseña ha sido actualizada correctamente. Ya puedes iniciar sesión con tu nueva clave.
        </div>
        <Link href="/login" className="block">
          <Button type="button" fullWidth size="lg">
            Ir a iniciar sesión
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
        label="Nueva contraseña"
        name="newPassword"
        type="password"
        required
        minLength={8}
        autoComplete="new-password"
        value={newPassword}
        onChange={(e) => setNewPassword(e.target.value)}
        placeholder="Mínimo 8 caracteres"
      />

      <Input
        label="Confirmar nueva contraseña"
        name="confirmPassword"
        type="password"
        required
        minLength={8}
        autoComplete="new-password"
        value={confirmPassword}
        onChange={(e) => setConfirmPassword(e.target.value)}
        placeholder="Repite tu contraseña"
      />

      <Button type="submit" fullWidth size="lg" disabled={loading}>
        {loading ? "Guardando..." : "Guardar nueva contraseña"}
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
