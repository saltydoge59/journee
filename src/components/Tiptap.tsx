import { useEffect, useRef, useState } from 'react'
import { useEditor, EditorContent, BubbleMenu, FloatingMenu } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Underline from "@tiptap/extension-underline"
import Link from '@tiptap/extension-link'
import { Color } from '@tiptap/extension-color'
import TextStyle from '@tiptap/extension-text-style'
import { Bold, Italic, Underline as UnderlineIcon, Strikethrough, Link as LinkIcon, Heading2, Quote, List, Minus, Plus, Palette, X } from "lucide-react"

type Props = {
  content: string;
  editable?: boolean;
  onChange: (html: string) => void;
  // Image files dropped/pasted onto the text go to the day's photo grid.
  onFiles: (files: File[]) => void;
}

const imageFiles = (list?: FileList | null) => Array.from(list ?? []).filter((f) => f.type.startsWith("image/"));

// Mid-tone swatches that stay readable on both the light paper and dark themes.
const COLOURS = [
  { name: "Red", value: "#e5484d" },
  { name: "Blue", value: "#3e83f8" },
  { name: "Green", value: "#30a46c" },
];

const btn = (active: boolean) =>
  `rounded-sm p-1.5 ${active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary hover:text-foreground"}`;

const Tiptap = ({ onChange, content, editable = true, onFiles }: Props) => {
  const [blockMenuOpen, setBlockMenuOpen] = useState(false);
  const [colourMenuOpen, setColourMenuOpen] = useState(false);
  // editorProps are bound once at creation; read the latest callback through a ref.
  const filesRef = useRef(onFiles);
  filesRef.current = onFiles;

  const editor = useEditor({
    extensions: [StarterKit, Underline, Color, TextStyle,
    Link.configure(
      {
        openOnClick: false,
        autolink: true,
        linkOnPaste:true,
        defaultProtocol: 'https',
        protocols: ['http', 'https'],
        HTMLAttributes:{
          class:'text-blue-400 underline'
        },
        isAllowedUri: (url, ctx) => {
          try {
            const parsedUrl = url.includes(':') ? new URL(url) : new URL(`${ctx.defaultProtocol}://${url}`)
            if (!ctx.defaultValidate(parsedUrl.href)) return false
            const protocol = parsedUrl.protocol.replace(':', '')
            const allowedProtocols = ctx.protocols.map(p => (typeof p === 'string' ? p : p.scheme))
            return allowedProtocols.includes(protocol)
          } catch {
            return false
          }
        },
    })],
    editorProps:{
      attributes:{
        class:"journal-entry font-entry w-full min-h-[8rem] text-[17px] leading-[1.75] focus:outline-none"
      },
      handleDrop: (_view, event, _slice, moved) => {
        const files = imageFiles(event.dataTransfer?.files);
        if (moved || !files.length) return false;
        filesRef.current(files);
        return true; // ProseMirror preventDefaults, so the page-level drop handler skips it
      },
      handlePaste: (_view, event) => {
        const files = imageFiles(event.clipboardData?.files);
        if (!files.length) return false;
        filesRef.current(files);
        return true;
      },
    },
    onUpdate:({editor})=>{
      onChange(editor.getHTML());
    },
    content,
    editable,
  })

  // false: not an edit, so it mustn't reach onChange and be saved as one.
  useEffect(() => { editor?.setEditable(editable, false); }, [editor, editable]);

  if (!editor) return null;

  const setLink = () => {
    const url = window.prompt('URL', editor.getAttributes('link').href)
    if (url === null) return
    if (url === '') editor.chain().focus().extendMarkRange('link').unsetLink().run()
    else editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run()
  }

  const currentColour: string | undefined = editor.getAttributes('textStyle').color;

  return(
    <div className='relative w-full text-start'>
      <BubbleMenu editor={editor} tippyOptions={{ duration: 120, onHidden: () => setColourMenuOpen(false) }}
        className="flex items-center gap-0.5 rounded-md border border-border bg-popover p-1 shadow-lg">
        <button className={btn(editor.isActive("bold"))} aria-label="Bold" onClick={() => editor.chain().focus().toggleBold().run()}><Bold className="h-4 w-4"/></button>
        <button className={btn(editor.isActive("italic"))} aria-label="Italic" onClick={() => editor.chain().focus().toggleItalic().run()}><Italic className="h-4 w-4"/></button>
        <button className={btn(editor.isActive("underline"))} aria-label="Underline" onClick={() => editor.chain().focus().toggleUnderline().run()}><UnderlineIcon className="h-4 w-4"/></button>
        <button className={btn(editor.isActive("strike"))} aria-label="Strikethrough" onClick={() => editor.chain().focus().toggleStrike().run()}><Strikethrough className="h-4 w-4"/></button>
        <button className={btn(editor.isActive("link"))} aria-label="Link" onClick={setLink}><LinkIcon className="h-4 w-4"/></button>
        <button className={btn(colourMenuOpen || !!currentColour)} aria-label="Text colour" aria-expanded={colourMenuOpen} onClick={() => setColourMenuOpen((o) => !o)}>
          <Palette className="h-4 w-4" style={currentColour ? { color: currentColour } : undefined}/>
        </button>
        {colourMenuOpen && (
          <span className="flex items-center gap-1 px-1">
            {COLOURS.map((c) => (
              <button
                key={c.value}
                aria-label={c.name}
                title={c.name}
                onClick={() => editor.chain().focus().setColor(c.value).run()}
                className={`h-5 w-5 rounded-full border border-border transition-transform hover:scale-110 ${currentColour === c.value ? "ring-2 ring-ring ring-offset-1 ring-offset-popover" : ""}`}
                style={{ backgroundColor: c.value }}
              />
            ))}
            <button aria-label="Default colour" title="Default colour" onClick={() => editor.chain().focus().unsetColor().run()}
              className="flex h-5 w-5 items-center justify-center rounded-full border border-border text-muted-foreground hover:text-foreground">
              <X className="h-3 w-3"/>
            </button>
          </span>
        )}
        <span className="mx-1 h-5 w-px bg-border"/>
        <button className={btn(editor.isActive("heading", { level: 2 }))} aria-label="Heading" onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}><Heading2 className="h-4 w-4"/></button>
        <button className={btn(editor.isActive("blockquote"))} aria-label="Quote" onClick={() => editor.chain().focus().toggleBlockquote().run()}><Quote className="h-4 w-4"/></button>
      </BubbleMenu>

      {/* Notion-style "+" on empty lines: quick access to block types. */}
      <FloatingMenu editor={editor} tippyOptions={{ duration: 120, onHidden: () => setBlockMenuOpen(false) }}>
        <div className="flex items-center gap-0.5 -translate-x-1">
          <button className={btn(false)} aria-label="Add block" onClick={() => setBlockMenuOpen((o) => !o)}>
            <Plus className={`h-4 w-4 transition-transform ${blockMenuOpen ? "rotate-45" : ""}`}/>
          </button>
          {blockMenuOpen && (
            <div className="flex items-center gap-0.5 rounded-md border border-border bg-popover p-1 shadow-lg">
              <button className={btn(false)} aria-label="Heading" onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}><Heading2 className="h-4 w-4"/></button>
              <button className={btn(false)} aria-label="Bullet list" onClick={() => editor.chain().focus().toggleBulletList().run()}><List className="h-4 w-4"/></button>
              <button className={btn(false)} aria-label="Quote" onClick={() => editor.chain().focus().toggleBlockquote().run()}><Quote className="h-4 w-4"/></button>
              <button className={btn(false)} aria-label="Divider" onClick={() => editor.chain().focus().setHorizontalRule().run()}><Minus className="h-4 w-4"/></button>
            </div>
          )}
        </div>
      </FloatingMenu>

      {editable && editor.isEmpty && (
        <p className="font-entry pointer-events-none absolute left-0 top-0 text-[17px] leading-[1.75] text-muted-foreground/60">
          Start writing…
        </p>
      )}
      <EditorContent editor={editor}/>
    </div>
  )
}

export default Tiptap
