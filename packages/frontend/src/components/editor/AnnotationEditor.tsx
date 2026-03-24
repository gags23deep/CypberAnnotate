import { useCallback, forwardRef, useImperativeHandle } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import CodeBlock from '@tiptap/extension-code-block';
import Placeholder from '@tiptap/extension-placeholder';
import Mention from '@tiptap/extension-mention';
import { cn } from '@/lib/utils';

/**
 * TipTap-based rich text editor for annotation body.
 *
 * PRD 5.1: "Support rich text in comments (bold, italic, links, images, code blocks)"
 * PRD 6.3: "@mention functionality in annotation comments"
 */

export interface AnnotationEditorProps {
  /** Initial HTML content */
  content?: string;
  /** Placeholder text */
  placeholder?: string;
  /** Called on every content change */
  onChange?: (html: string, plainText: string) => void;
  /** Called when user types @ — provide mention suggestions */
  onMentionQuery?: (query: string) => Promise<Array<{ id: string; label: string }>>;
  /** Additional class names */
  className?: string;
  /** Editor is read-only */
  readOnly?: boolean;
}

export interface AnnotationEditorRef {
  getHTML: () => string;
  getPlainText: () => string;
  clear: () => void;
  focus: () => void;
}

export const AnnotationEditor = forwardRef<AnnotationEditorRef, AnnotationEditorProps>(
  ({ content = '', placeholder = 'Add a comment...', onChange, className, readOnly = false }, ref) => {
    const editor = useEditor({
      extensions: [
        StarterKit.configure({
          codeBlock: false, // We use the separate CodeBlock extension
        }),
        Link.configure({
          openOnClick: false,
          HTMLAttributes: { class: 'text-blue-600 underline' },
        }),
        Image,
        CodeBlock.configure({
          HTMLAttributes: { class: 'bg-muted rounded p-2 text-sm font-mono' },
        }),
        Placeholder.configure({ placeholder }),
        Mention.configure({
          HTMLAttributes: { class: 'text-blue-600 font-semibold' },
          renderText: ({ node }) => `@${node.attrs.label}`,
          suggestion: {
            char: '@',
            items: async ({ query }: { query: string }) => {
              if (!onMentionQuery) return [];
              return onMentionQuery(query);
            },
          },
        }),
      ],
      content,
      editable: !readOnly,
      onUpdate: ({ editor: ed }) => {
        const html = ed.getHTML();
        const text = ed.getText();
        onChange?.(html, text);
      },
      editorProps: {
        attributes: {
          class: cn(
            'prose prose-sm max-w-none focus:outline-none min-h-[60px] p-3',
            'dark:prose-invert',
          ),
        },
      },
    });

    useImperativeHandle(ref, () => ({
      getHTML: () => editor?.getHTML() || '',
      getPlainText: () => editor?.getText() || '',
      clear: () => editor?.commands.clearContent(),
      focus: () => editor?.commands.focus(),
    }));

    return (
      <div className={cn('border rounded-md overflow-hidden bg-background', className)}>
        {/* Toolbar */}
        {!readOnly && editor && (
          <div className="flex items-center gap-1 border-b px-2 py-1 bg-muted/50">
            <ToolbarButton
              active={editor.isActive('bold')}
              onClick={() => editor.chain().focus().toggleBold().run()}
              title="Bold"
            >
              B
            </ToolbarButton>
            <ToolbarButton
              active={editor.isActive('italic')}
              onClick={() => editor.chain().focus().toggleItalic().run()}
              title="Italic"
            >
              <em>I</em>
            </ToolbarButton>
            <ToolbarButton
              active={editor.isActive('strike')}
              onClick={() => editor.chain().focus().toggleStrike().run()}
              title="Strikethrough"
            >
              <s>S</s>
            </ToolbarButton>
            <div className="w-px h-4 bg-border mx-1" />
            <ToolbarButton
              active={editor.isActive('bulletList')}
              onClick={() => editor.chain().focus().toggleBulletList().run()}
              title="Bullet list"
            >
              &#8226;
            </ToolbarButton>
            <ToolbarButton
              active={editor.isActive('orderedList')}
              onClick={() => editor.chain().focus().toggleOrderedList().run()}
              title="Numbered list"
            >
              1.
            </ToolbarButton>
            <ToolbarButton
              active={editor.isActive('codeBlock')}
              onClick={() => editor.chain().focus().toggleCodeBlock().run()}
              title="Code block"
            >
              {'</>'}
            </ToolbarButton>
            <ToolbarButton
              active={editor.isActive('blockquote')}
              onClick={() => editor.chain().focus().toggleBlockquote().run()}
              title="Quote"
            >
              &ldquo;
            </ToolbarButton>
          </div>
        )}

        {/* Editor content */}
        <EditorContent editor={editor} />
      </div>
    );
  },
);

AnnotationEditor.displayName = 'AnnotationEditor';

/** Simple toolbar toggle button. */
function ToolbarButton({
  active,
  onClick,
  title,
  children,
}: {
  active: boolean;
  onClick: () => void;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={cn(
        'px-2 py-1 rounded text-sm font-medium transition-colors min-w-[28px] min-h-[28px]',
        active ? 'bg-primary text-primary-foreground' : 'hover:bg-muted',
      )}
    >
      {children}
    </button>
  );
}
