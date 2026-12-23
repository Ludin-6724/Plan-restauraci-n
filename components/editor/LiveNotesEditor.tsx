"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { Placeholder } from "@tiptap/extensions";
import {
  Bold,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Undo2,
} from "lucide-react";
import { notesMarkdownExtensions } from "./notes-extensions";

export type LiveNotesEditorProps = {
  value: string;
  onChange: (markdown: string) => void;
  /** Changing this key resets the editor content (e.g. switching chapters or notes). */
  docKey: string;
  placeholder?: string;
  minHeightClass?: string;
  ariaLabel?: string;
  /** Extra toolbar content rendered at the end (e.g. templates or verse insertion). */
  toolbarExtra?: ReactNode;
  /** Optional shortcut callback triggered by Cmd+Enter / Ctrl+Enter. */
  onSubmitShortcut?: () => void;
  /** Optional custom helper line below the editor; pass `null` to hide. */
  shortcutHint?: ReactNode;
  /** Focus the editor at the end on mount / docKey change when true. */
  autoFocus?: boolean;
};

type ToolButtonProps = {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
};

function ToolButton({ label, active, disabled, onClick, children }: ToolButtonProps) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      // Keep the editor selection while clicking toolbar buttons
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`inline-flex items-center justify-center min-h-11 min-w-11 rounded-lg border transition-colors disabled:opacity-40 ${
        active
          ? "border-primary bg-primary/20 text-primary-bright"
          : "border-line bg-surface-soft text-ink hover:bg-hover"
      }`}
    >
      {children}
    </button>
  );
}

/** WYSIWYG notes editor that stores markdown and renders formatting while typing. */
export function LiveNotesEditor({
  value,
  onChange,
  docKey,
  placeholder = "Escribe tus notas…",
  minHeightClass = "min-h-[min(50vh,28rem)]",
  ariaLabel = "Editor de notas",
  toolbarExtra,
  onSubmitShortcut,
  shortcutHint,
  autoFocus = false,
}: LiveNotesEditorProps) {
  const lastMarkdownRef = useRef(value);
  const onChangeRef = useRef(onChange);
  const onSubmitRef = useRef(onSubmitShortcut);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    onSubmitRef.current = onSubmitShortcut;
  }, [onSubmitShortcut]);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [...notesMarkdownExtensions(), Placeholder.configure({ placeholder })],
    content: value,
    contentType: "markdown",
    editorProps: {
      attributes: {
        class: `notes-prose input-field ${minHeightClass} focus:outline-none`,
        "aria-label": ariaLabel,
        role: "textbox",
        "aria-multiline": "true",
      },
      handleKeyDown: (_view, event) => {
        if ((event.metaKey || event.ctrlKey) && event.key === "Enter" && onSubmitRef.current) {
          event.preventDefault();
          onSubmitRef.current();
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor: ed }) => {
      const md = ed.isEmpty ? "" : ed.getMarkdown();
      lastMarkdownRef.current = md;
      onChangeRef.current(md);
    },
  });

  /* Reset content when the document changes (chapter or note switch) */
  useEffect(() => {
    if (!editor) return;
    lastMarkdownRef.current = value;
    editor.commands.setContent(value, { contentType: "markdown", emitUpdate: false });
    if (autoFocus) {
      editor.commands.focus("end");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on document switch
  }, [editor, docKey]);

  /* Sync external edits (e.g. template insertion or another instance) while unfocused */
  useEffect(() => {
    if (!editor || editor.isFocused) return;
    if (value === lastMarkdownRef.current) return;
    lastMarkdownRef.current = value;
    editor.commands.setContent(value, { contentType: "markdown", emitUpdate: false });
  }, [editor, value]);

  const state = useEditorState({
    editor,
    selector: ({ editor: ed }) =>
      ed
        ? {
            h2: ed.isActive("heading", { level: 2 }),
            h3: ed.isActive("heading", { level: 3 }),
            bold: ed.isActive("bold"),
            italic: ed.isActive("italic"),
            bullet: ed.isActive("bulletList"),
            ordered: ed.isActive("orderedList"),
            quote: ed.isActive("blockquote"),
            canUndo: ed.can().undo(),
            canRedo: ed.can().redo(),
          }
        : null,
  });

  const run = (fn: (chain: NonNullable<typeof editor>["commands"]) => void) => {
    if (!editor) return;
    fn(editor.commands);
  };

  return (
    <div className="space-y-2">
      <div
        role="toolbar"
        aria-label="Formato de notas"
        className="flex flex-wrap items-center gap-1.5"
      >
        <ToolButton label="Subtítulo" active={state?.h2} onClick={() => run((c) => c.toggleHeading({ level: 2 }))}>
          <Heading2 size={16} aria-hidden="true" />
        </ToolButton>
        <ToolButton label="Encabezado menor" active={state?.h3} onClick={() => run((c) => c.toggleHeading({ level: 3 }))}>
          <Heading3 size={16} aria-hidden="true" />
        </ToolButton>
        <ToolButton label="Negrita" active={state?.bold} onClick={() => run((c) => c.toggleBold())}>
          <Bold size={16} aria-hidden="true" />
        </ToolButton>
        <ToolButton label="Cursiva" active={state?.italic} onClick={() => run((c) => c.toggleItalic())}>
          <Italic size={16} aria-hidden="true" />
        </ToolButton>
        <ToolButton label="Viñetas" active={state?.bullet} onClick={() => run((c) => c.toggleBulletList())}>
          <List size={16} aria-hidden="true" />
        </ToolButton>
        <ToolButton label="Lista numerada" active={state?.ordered} onClick={() => run((c) => c.toggleOrderedList())}>
          <ListOrdered size={16} aria-hidden="true" />
        </ToolButton>
        <ToolButton label="Cita" active={state?.quote} onClick={() => run((c) => c.toggleBlockquote())}>
          <Quote size={16} aria-hidden="true" />
        </ToolButton>
        <ToolButton label="Separador" onClick={() => run((c) => c.setHorizontalRule())}>
          <Minus size={16} aria-hidden="true" />
        </ToolButton>
        <span className="mx-0.5 h-6 w-px bg-line" aria-hidden="true" />
        <ToolButton label="Deshacer" disabled={!state?.canUndo} onClick={() => run((c) => c.undo())}>
          <Undo2 size={16} aria-hidden="true" />
        </ToolButton>
        <ToolButton label="Rehacer" disabled={!state?.canRedo} onClick={() => run((c) => c.redo())}>
          <Redo2 size={16} aria-hidden="true" />
        </ToolButton>
        {toolbarExtra}
      </div>
      {editor ? (
        <EditorContent editor={editor} />
      ) : (
        <div className={`input-field ${minHeightClass} text-sm text-subtle`} aria-hidden="true">
          Cargando editor…
        </div>
      )}
      {shortcutHint !== null && (
        <p className="text-[11px] text-subtle">
          {shortcutHint ?? (
            <>
              Atajos: <kbd>##</kbd> subtítulo · <kbd>-</kbd> viñeta · <kbd>&gt;</kbd> cita ·{" "}
              <kbd>**texto**</kbd> negrita
              {onSubmitShortcut ? (
                <>
                  {" "}
                  · <kbd>⌘/Ctrl+Enter</kbd> guardar
                </>
              ) : null}
            </>
          )}
        </p>
      )}
    </div>
  );
}
