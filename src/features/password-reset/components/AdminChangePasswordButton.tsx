"use client";

import { useState } from "react";
import { adminResetUserPasswordAction } from "@/app/admin/actions";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { toast } from "@/lib/toast";

interface AdminChangePasswordButtonProps {
  userId: string;
  userName: string;
  userEmail: string;
}

export default function AdminChangePasswordButton({
  userId,
  userName,
  userEmail,
}: AdminChangePasswordButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleClose = () => {
    if (loading) return;
    setIsOpen(false);
    setNewPassword("");
    setConfirmPassword("");
    setError("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (newPassword.length < 8) {
      setError("La contraseña debe tener al menos 8 caracteres.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("Las contraseñas no coinciden.");
      return;
    }

    setLoading(true);
    try {
      const result = await adminResetUserPasswordAction({
        targetUserId: userId,
        newPassword,
        confirmPassword,
      });

      if (!result.success) {
        setError(result.error || "No se pudo actualizar la contraseña.");
        return;
      }

      toast.success(`Contraseña actualizada para ${userEmail || userName}`);
      setIsOpen(false);
      setNewPassword("");
      setConfirmPassword("");
      setError("");
    } catch {
      setError("Ocurrió un error inesperado al actualizar la contraseña.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={() => setIsOpen(true)}
        className="border-amber-300 text-amber-900 hover:bg-amber-100 text-xs font-bold uppercase tracking-wider"
      >
        Cambiar clave
      </Button>

      <Modal
        isOpen={isOpen}
        onClose={handleClose}
        title="Cambiar contraseña"
        maxWidth="sm"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="bg-slate-50 border border-slate-200 p-3 text-sm">
            <div className="font-bold text-slate-900">{userName}</div>
            {userEmail && <div className="text-slate-600 text-xs mt-0.5 break-all">{userEmail}</div>}
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-3 py-2.5 text-sm font-medium">
              {error}
            </div>
          )}

          <Input
            label="Nueva contraseña"
            type="password"
            name="newPassword"
            required
            minLength={8}
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Mínimo 8 caracteres"
          />

          <Input
            label="Confirmar contraseña"
            type="password"
            name="confirmPassword"
            required
            minLength={8}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Repite la contraseña"
          />

          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2 border-t border-slate-100">
            <Button
              type="button"
              variant="secondary"
              onClick={handleClose}
              disabled={loading}
              className="w-full sm:w-auto"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={loading}
              className="w-full sm:w-auto bg-amber-600 hover:bg-amber-700 text-white"
            >
              {loading ? "Guardando..." : "Guardar contraseña"}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
