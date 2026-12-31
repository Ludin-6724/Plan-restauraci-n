"use client";

import { useState, type FormEvent } from "react";
import { PrimaryButton, SecondaryButton } from "@/components/ui/Glass";
import { SlideSheet } from "@/components/ui/SlideSheet";

type Props = {
  mode: "create" | "edit";
  initialTitle?: string;
  initialAuthor?: string;
  busy?: boolean;
  onSubmit: (title: string, author: string) => void;
  onClose: () => void;
};

/** Sheet for adding a new book or editing an existing book's title & author. */
export function BookFormSheet({
  mode,
  initialTitle = "",
  initialAuthor = "",
  busy,
  onSubmit,
  onClose,
}: Props) {
  const [title, setTitle] = useState(initialTitle);
  const [author, setAuthor] = useState(initialAuthor);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle || busy) return;
    onSubmit(cleanTitle, author.trim());
    onClose();
  };

  return (
    <SlideSheet
      open
      title={mode === "create" ? "Agregar nuevo libro" : "Editar libro"}
      subtitle={
        mode === "create"
          ? "Se abrirá automáticamente en tu estantería de Leyendo"
          : "Actualiza título o autor sin afectar tus notas"
      }
      onClose={onClose}
    >
      <form id="book-meta-form" onSubmit={handleSubmit} className="space-y-4">
        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-muted">Título del libro</span>
          <input
            type="text"
            name="book_title"
            autoComplete="off"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ej. Hábitos Atómicos…"
            className="input-field text-base sm:text-sm"
          />
        </label>

        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-muted">Autor (opcional)</span>
          <input
            type="text"
            name="book_author"
            autoComplete="off"
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
            placeholder="Ej. James Clear…"
            className="input-field text-base sm:text-sm"
          />
        </label>

        <div className="flex flex-wrap items-center gap-2 pt-2">
          <PrimaryButton
            type="submit"
            disabled={busy || !title.trim()}
            className="min-h-11 flex-1 sm:flex-none justify-center"
          >
            {busy
              ? "Guardando…"
              : mode === "create"
                ? "Agregar libro"
                : "Guardar cambios"}
          </PrimaryButton>
          <SecondaryButton onClick={onClose} className="min-h-11">
            Cancelar
          </SecondaryButton>
        </div>
      </form>
    </SlideSheet>
  );
}
