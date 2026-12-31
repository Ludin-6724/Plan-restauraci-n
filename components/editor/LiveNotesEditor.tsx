"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { Placeholder } from "@tiptap/extensions";
import {
  AlignCenter,
  AlignLeft,
  Bold,
  ChevronDown,
  ChevronUp,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Minus,
  Pilcrow,
  Quote,
  Redo2,
  Type,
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
  /** Distraction-free chrome: borderless writing surface and collapsible compact formatting bar. */
  quietChrome?: boolean;
};

type ToolButtonProps = {
  label: string;
  active?: boolean;
  disabled?: boolean;
  compact?: boolean;
  onClick: () => void;
  children: ReactNode;
};

function ToolButton({ label, active, disabled, compact = false, onClick, children }: ToolButtonProps) {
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
      className={`shrink-0 inline-flex items-center justify-center rounded-lg transition-colors disabled:opacity-35 ${
        compact
          ? active
            ? "h-8 w-8 border border-primary/50 bg-primary/15 text-primary-bright"
            : "h-8 w-8 border border-transparent text-muted hover:bg-hover hover:text-ink"
          : `min-h-10 min-w-10 sm:min-h-11 sm:min-w-11 border ${
              active
                ? "border-primary bg-primary/20 text-primary-bright"
                : "border-line bg-surface-soft text-ink hover:bg-hover"
            }`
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
  quietChrome = false,
}: LiveNotesEditorProps) {
  const [toolsOpen, setToolsOpen] = useState(false);
  const lastMarkdownRef = useRef(value);
  const onChangeRef = useRef(onChange);
  const onSubmitRef = useRef(onSubmitShortcut);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    onSubmitRef.current = onSubmitShortcut;
  }, [onSubmitShortcut]);

  const editorSurfaceClass = quietChrome
    ? `notes-prose notes-prose--quiet ${minHeightClass} focus:outline-none`
    : `notes-prose input-field ${minHeightClass} focus:outline-none`;

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [...notesMarkdownExtensions(), Placeholder.configure({ placeholder })],
    content: value,
    contentType: "markdown",
    editorProps: {
      attributes: {
        class: editorSurfaceClass,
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
            paragraph: ed.isActive("paragraph"),
            h1: ed.isActive("heading", { level: 1 }),
            h2: ed.isActive("heading", { level: 2 }),
            h3: ed.isActive("heading", { level: 3 }),
            centered: ed.isActive({ textAlign: "center" }),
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

  const setParagraphKeepAlign = () => {
    if (!editor) return;
    const align = editor.isActive({ textAlign: "center" }) ? "center" : "left";
    editor.chain().setParagraph().setTextAlign(align).run();
  };

  const toggleHeadingKeepAlign = (level: 1 | 2 | 3) => {
    if (!editor) return;
    const align = editor.isActive({ textAlign: "center" }) ? "center" : "left";
    editor.chain().toggleHeading({ level }).setTextAlign(align).run();
  };

  const iconSize = quietChrome ? 14 : 16;

  const toolbarButtons = (
    <>
      <ToolButton
        label="Párrafo"
        compact={quietChrome}
        active={state?.paragraph}
        onClick={setParagraphKeepAlign}
      >
        <Pilcrow size={iconSize} aria-hidden="true" />
      </ToolButton>
      <ToolButton
        label="Título 1"
        compact={quietChrome}
        active={state?.h1}
        onClick={() => toggleHeadingKeepAlign(1)}
      >
        <Heading1 size={iconSize} aria-hidden="true" />
      </ToolButton>
      <ToolButton
        label="Subtítulo (Título 2)"
        compact={quietChrome}
        active={state?.h2}
        onClick={() => toggleHeadingKeepAlign(2)}
      >
        <Heading2 size={iconSize} aria-hidden="true" />
      </ToolButton>
      <ToolButton
        label="Encabezado menor (Título 3)"
        compact={quietChrome}
        active={state?.h3}
        onClick={() => toggleHeadingKeepAlign(3)}
      >
        <Heading3 size={iconSize} aria-hidden="true" />
      </ToolButton>
      <span className={`shrink-0 mx-0.5 ${quietChrome ? "h-4" : "h-6"} w-px bg-line`} aria-hidden="true" />
      <ToolButton
        label="Alinear a la izquierda"
        compact={quietChrome}
        active={state ? !state.centered : false}
        onClick={() => run((c) => c.setTextAlign("left"))}
      >
        <AlignLeft size={iconSize} aria-hidden="true" />
      </ToolButton>
      <ToolButton
        label="Centrar texto"
        compact={quietChrome}
        active={state?.centered}
        onClick={() => run((c) => c.toggleCenterAlign())}
      >
        <AlignCenter size={iconSize} aria-hidden="true" />
      </ToolButton>
      <span className={`shrink-0 mx-0.5 ${quietChrome ? "h-4" : "h-6"} w-px bg-line`} aria-hidden="true" />
      <ToolButton
        label="Negrita"
        compact={quietChrome}
        active={state?.bold}
        onClick={() => run((c) => c.toggleBold())}
      >
        <Bold size={iconSize} aria-hidden="true" />
      </ToolButton>
      <ToolButton
        label="Cursiva"
        compact={quietChrome}
        active={state?.italic}
        onClick={() => run((c) => c.toggleItalic())}
      >
        <Italic size={iconSize} aria-hidden="true" />
      </ToolButton>
      <ToolButton
        label="Viñetas"
        compact={quietChrome}
        active={state?.bullet}
        onClick={() => run((c) => c.toggleBulletList())}
      >
        <List size={iconSize} aria-hidden="true" />
      </ToolButton>
      <ToolButton
        label="Lista numerada"
        compact={quietChrome}
        active={state?.ordered}
        onClick={() => run((c) => c.toggleOrderedList())}
      >
        <ListOrdered size={iconSize} aria-hidden="true" />
      </ToolButton>
      <ToolButton
        label="Cita"
        compact={quietChrome}
        active={state?.quote}
        onClick={() => run((c) => c.toggleBlockquote())}
      >
        <Quote size={iconSize} aria-hidden="true" />
      </ToolButton>
      <ToolButton
        label="Separador"
        compact={quietChrome}
        onClick={() => run((c) => c.setHorizontalRule())}
      >
        <Minus size={iconSize} aria-hidden="true" />
      </ToolButton>
      <span className={`shrink-0 mx-0.5 ${quietChrome ? "h-4" : "h-6"} w-px bg-line`} aria-hidden="true" />
      <ToolButton
        label="Deshacer"
        compact={quietChrome}
        disabled={!state?.canUndo}
        onClick={() => run((c) => c.undo())}
      >
        <Undo2 size={iconSize} aria-hidden="true" />
      </ToolButton>
      <ToolButton
        label="Rehacer"
        compact={quietChrome}
        disabled={!state?.canRedo}
        onClick={() => run((c) => c.redo())}
      >
        <Redo2 size={iconSize} aria-hidden="true" />
      </ToolButton>
      {toolbarExtra}
    </>
  );

  const showHint = shortcutHint !== null && (!quietChrome || toolsOpen);

  return (
    <div className={`${quietChrome ? "space-y-1.5" : "space-y-2"} min-w-0 max-w-full`}>
      {quietChrome ? (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setToolsOpen((v) => !v)}
              aria-expanded={toolsOpen}
              className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium transition-colors ${
                toolsOpen
                  ? "bg-surface-soft text-ink"
                  : "text-subtle hover:bg-hover hover:text-muted"
              }`}
            >
              <Type size={13} aria-hidden="true" />
              <span>Formato</span>
              {toolsOpen ? (
                <ChevronUp size={13} aria-hidden="true" />
              ) : (
                <ChevronDown size={13} aria-hidden="true" />
              )}
            </button>

            {!toolsOpen && (state?.canUndo || state?.canRedo) && (
              <div className="inline-flex items-center gap-0.5">
                <ToolButton
                  label="Deshacer"
                  compact
                  disabled={!state?.canUndo}
                  onClick={() => run((c) => c.undo())}
                >
                  <Undo2 size={14} aria-hidden="true" />
                </ToolButton>
                <ToolButton
                  label="Rehacer"
                  compact
                  disabled={!state?.canRedo}
                  onClick={() => run((c) => c.redo())}
                >
                  <Redo2 size={14} aria-hidden="true" />
                </ToolButton>
              </div>
            )}
          </div>

          {toolsOpen && (
            <div
              role="toolbar"
              aria-label="Formato de notas"
              className="flex flex-wrap items-center gap-1 rounded-xl border border-line/70 bg-surface-soft/50 px-1.5 py-1"
            >
              {toolbarButtons}
            </div>
          )}
        </div>
      ) : (
        <div
          role="toolbar"
          aria-label="Formato de notas"
          className="flex items-center gap-1 sm:gap-1.5 overflow-x-auto pb-1 scrollbar-none sm:flex-wrap sm:overflow-visible sm:pb-0 min-w-0 max-w-full"
        >
          {toolbarButtons}
        </div>
      )}

      {editor ? (
        <EditorContent editor={editor} />
      ) : (
        <div
          className={
            quietChrome
              ? `notes-prose notes-prose--quiet ${minHeightClass} text-sm text-subtle`
              : `input-field ${minHeightClass} text-sm text-subtle`
          }
          aria-hidden="true"
        >
          Cargando editor…
        </div>
      )}
      {showHint && (
        <p className="text-[11px] text-subtle">
          {shortcutHint ?? (
            <>
              Atajos: <kbd>#</kbd> título · <kbd>##</kbd> subtítulo · <kbd>-</kbd> viñeta ·{" "}
              <kbd>&gt;</kbd> cita · <kbd>**texto**</kbd> negrita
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
