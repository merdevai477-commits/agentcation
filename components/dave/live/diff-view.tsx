import type { LiveFileChange } from '@/lib/dave/live-api'

/** Shows each find/replace edit as removed/added lines (the PR itself has the full-file diff). */
export function DiffView({ files }: { files: LiveFileChange[] }) {
  return (
    <div dir="ltr">
      {files.map((file) => (
        <div key={file.path} className="dv-diff">
          <div className="dv-diff__path dv-mono">{file.path}</div>
          {file.edits.map((edit, i) => (
            <pre key={i}>
              {edit.find.split('\n').map((line, n) => (
                <span key={`d${n}`} className="is-del">
                  - {line}
                </span>
              ))}
              {edit.replace.split('\n').map((line, n) => (
                <span key={`a${n}`} className="is-add">
                  + {line}
                </span>
              ))}
            </pre>
          ))}
        </div>
      ))}
    </div>
  )
}
