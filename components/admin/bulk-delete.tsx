"use client";

import { useRef, useState } from "react";
import { fetcher } from "@/lib/fetcher";
import { mcConfirm } from "@/lib/mc-modal-global";

export function useBulkDelete(resource: string, refresh: () => Promise<void>) {
  const [selected, setSelected] = useState<number[]>([]);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);

  return {
    select(id: number, label: string) {
      return (
        <input type="checkbox" aria-label={`选择 ${label}`} checked={selected.includes(id)} disabled={busy}
          onChange={event => {
            const checked = event.target.checked;
            setSelected(current => checked ? [...current, id] : current.filter(item => item !== id));
          }}
        />
      );
    },
    toolbar(ids: number[]) {
      const visible = ids.filter(id => selected.includes(id));
      async function remove() {
        if (!visible.length || pending.current) return;
        pending.current = true;
        setBusy(true);
        try {
          if (!(await mcConfirm(`确认删除这 ${visible.length} 条选中记录？`))) return;
          const result = await fetcher<{ deleted: number }>("/api/admin/bulk-delete", {
            method: "POST",
            body: JSON.stringify({ resource, ids: visible }),
          });
          setSelected([]);
          await refresh();
          setStatus(`已删除 ${result.deleted} 条记录`);
        } catch (error) {
          setStatus(error instanceof Error ? error.message : "批量删除失败");
        } finally {
          setBusy(false);
          pending.current = false;
        }
      }
      return (
        <div className="my-2 flex flex-wrap items-center gap-2 text-sm">
          <button type="button" disabled={busy || !ids.length} className="mc-btn mc-btn-stone" onClick={() => setSelected(ids.slice(0, 100))}>选择当前列表</button>
          <button type="button" disabled={busy || !selected.length} className="mc-btn mc-btn-stone" onClick={() => setSelected([])}>清空选择</button>
          <button type="button" disabled={busy || !visible.length || visible.length > 100} className="mc-btn" onClick={() => void remove()}>批量删除（{visible.length}）</button>
          <span role="status">{status}</span>
        </div>
      );
    },
  };
}
