"use client";

import type { Editor } from "@tiptap/react";
import {
  Bold,
  Code,
  Italic,
  Link2,
  List,
  ListOrdered,
  ListTodo,
  Minus,
  Quote,
  Redo2,
  Strikethrough,
  Table as TableIcon,
  Underline as UnderlineIcon,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { AiRewrite } from "@/components/app/ai-rewrite";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";

interface Tool {
  icon: LucideIcon;
  label: string;
  run: () => void;
  active?: boolean;
  disabled?: boolean;
}

export function EditorToolbar({ editor, onAiEdit }: { editor: Editor; onAiEdit: () => void }) {
  const groups: Tool[][] = [
    [
      { icon: Undo2, label: "Undo", run: () => editor.chain().focus().undo().run(), disabled: !editor.can().undo() },
      { icon: Redo2, label: "Redo", run: () => editor.chain().focus().redo().run(), disabled: !editor.can().redo() },
    ],
    [
      { icon: Bold, label: "Bold", run: () => editor.chain().focus().toggleBold().run(), active: editor.isActive("bold") },
      { icon: Italic, label: "Italic", run: () => editor.chain().focus().toggleItalic().run(), active: editor.isActive("italic") },
      {
        icon: UnderlineIcon,
        label: "Underline",
        run: () => editor.chain().focus().toggleUnderline().run(),
        active: editor.isActive("underline"),
      },
      {
        icon: Strikethrough,
        label: "Strikethrough",
        run: () => editor.chain().focus().toggleStrike().run(),
        active: editor.isActive("strike"),
      },
      { icon: Code, label: "Inline code", run: () => editor.chain().focus().toggleCode().run(), active: editor.isActive("code") },
    ],
    [
      {
        icon: List,
        label: "Bulleted list",
        run: () => editor.chain().focus().toggleBulletList().run(),
        active: editor.isActive("bulletList"),
      },
      {
        icon: ListOrdered,
        label: "Numbered list",
        run: () => editor.chain().focus().toggleOrderedList().run(),
        active: editor.isActive("orderedList"),
      },
      {
        icon: ListTodo,
        label: "Task list",
        run: () => editor.chain().focus().toggleTaskList().run(),
        active: editor.isActive("taskList"),
      },
      {
        icon: Quote,
        label: "Quote",
        run: () => editor.chain().focus().toggleBlockquote().run(),
        active: editor.isActive("blockquote"),
      },
    ],
    [
      {
        icon: Link2,
        label: "Link",
        run: () => {
          const previous = editor.getAttributes("link").href as string | undefined;
          const href = window.prompt("Link URL", previous ?? "https://");
          if (href === null) return;
          if (!href.trim()) {
            editor.chain().focus().unsetLink().run();
            return;
          }
          // Only http(s) and mailto, so a javascript: URL can never be stored.
          if (!/^(https?:|mailto:)/i.test(href.trim())) {
            window.alert("Links must start with http://, https:// or mailto:");
            return;
          }
          editor.chain().focus().extendMarkRange("link").setLink({ href: href.trim() }).run();
        },
        active: editor.isActive("link"),
      },
      {
        icon: TableIcon,
        label: "Insert table",
        run: () => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
      },
      { icon: Minus, label: "Divider", run: () => editor.chain().focus().setHorizontalRule().run() },
    ],
  ];

  const blockValue = editor.isActive("heading", { level: 1 })
    ? "h1"
    : editor.isActive("heading", { level: 2 })
      ? "h2"
      : editor.isActive("heading", { level: 3 })
        ? "h3"
        : editor.isActive("codeBlock")
          ? "code"
          : "p";

  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      className="flex flex-wrap items-center gap-1 border-b border-line bg-surface px-4 py-2 sm:px-6"
    >
      <select
        aria-label="Text style"
        value={blockValue}
        onChange={(e) => {
          const chain = editor.chain().focus();
          const value = e.target.value;
          if (value === "p") chain.setParagraph().run();
          else if (value === "code") chain.toggleCodeBlock().run();
          else chain.toggleHeading({ level: Number(value.slice(1)) as 1 | 2 | 3 }).run();
        }}
        className="mr-1 h-8 rounded-lg border border-line bg-surface px-2 text-[13px]"
      >
        <option value="p">Paragraph</option>
        <option value="h1">Heading 1</option>
        <option value="h2">Heading 2</option>
        <option value="h3">Heading 3</option>
        <option value="code">Code block</option>
      </select>

      {groups.map((group, i) => (
        <div key={i} className="flex items-center gap-0.5">
          {i > 0 && <span aria-hidden className="mx-1 h-5 w-px bg-line" />}
          {group.map((tool) => (
            <Tooltip key={tool.label} label={tool.label}>
              <button
                type="button"
                aria-label={tool.label}
                aria-pressed={tool.active}
                disabled={tool.disabled}
                onMouseDown={(e) => e.preventDefault()}
                onClick={tool.run}
                className={cn(
                  "rounded-lg p-2 transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                  tool.active ? "bg-brand/10 text-brand-deep" : "text-ink-muted hover:bg-surface-2 hover:text-ink",
                )}
              >
                <tool.icon className="size-4" />
              </button>
            </Tooltip>
          ))}
        </div>
      ))}

      <span aria-hidden className="mx-1 h-5 w-px bg-line" />
      <AiRewrite editor={editor} onApplied={onAiEdit} />
    </div>
  );
}
