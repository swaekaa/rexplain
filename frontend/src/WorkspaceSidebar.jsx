/**
 * WorkspaceSidebar.jsx
 * --------------------
 * Persistent workspace sidebar styled in Cobalt Bust frosted liquid glass.
 * Uses a single persistent container + fixed-width inner crossfade layers
 * and CSS grid 0fr/1fr accordion so collapse/expand transitions are fluid.
 */
import { useState, useEffect, useRef } from "react";

function repoShortName(url) {
  const parts = url.replace(/\.git$/, "").split("/").filter(Boolean);
  const owner = parts[parts.length - 2] || "";
  const name = parts[parts.length - 1] || url;
  return { owner, name };
}

// ── Rename Input — isolated component so parent re-renders don't overwrite typing ──
function RenameInput({ thread, onSave, onCancel }) {
  const [draft, setDraft] = useState(thread.title);
  const inputRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const handleSave = () => {
    const title = draft.trim();
    if (title && title !== thread.title) {
      onSave(thread.id, title);
    }
    onCancel();
  };

  return (
    <div className="py-1 relative z-10">
      <input
        ref={inputRef}
        value={draft}
        onChange={e => setDraft(e.target.value)}
        onKeyDown={e => {
          if (e.key === "Enter") handleSave();
          if (e.key === "Escape") onCancel();
        }}
        onBlur={handleSave}
        className="w-full bg-white/[0.07] border border-[#fde047]/50 rounded-full px-3.5 py-1.5 text-white font-body text-[12px] font-medium focus:outline-none focus:border-[#fde047] shadow-inner"
        aria-label="Rename thread"
      />
    </div>
  );
}

export default function WorkspaceSidebar({
  currentRepoUrl,
  currentThreadId,
  onSelectRepo,
  onSelectThread,
  onNewThread,
  onDeleteThread,
  onRenameThread,
  threads,
  repositories,
  loadingThreads,
  isRepoSwitching,
  collapsed,
  onToggle,
}) {
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [renamingId, setRenamingId] = useState(null);
  const [expandedRepo, setExpandedRepo] = useState(currentRepoUrl);

  useEffect(() => {
    setExpandedRepo(currentRepoUrl);
  }, [currentRepoUrl]);

  const ease = "cubic-bezier(0.22, 1, 0.36, 1)";

  return (
    <div
      className="relative flex-shrink-0 mx-3.5 mb-4 mt-[4.5rem] bg-gradient-to-b from-white/[0.07] to-[#060f30]/30 backdrop-blur-2xl shadow-[0_24px_60px_rgba(0,0,0,0.32),inset_0_1px_0_rgba(255,255,255,0.14)] overflow-hidden z-20 border border-white/[0.08]"
      style={{
        width: collapsed ? 58 : 280,
        minWidth: collapsed ? 58 : 280,
        height: "calc(100% - 5.5rem)",
        borderRadius: collapsed ? 29 : 36,
        transition: `width 380ms ${ease}, min-width 380ms ${ease}, border-radius 380ms ${ease}`,
        willChange: "width, border-radius",
      }}
    >
      {/* ── Collapsed Dock Layer ── */}
      <div
        aria-hidden={!collapsed}
        className="absolute inset-0 flex flex-col items-center py-3.5 px-2 gap-3"
        style={{
          width: 58,
          opacity: collapsed ? 1 : 0,
          transform: collapsed ? "scale(1)" : "scale(0.94)",
          pointerEvents: collapsed ? "auto" : "none",
          transition: collapsed
            ? `opacity 240ms ease 110ms, transform 340ms ${ease} 60ms`
            : `opacity 140ms ease, transform 220ms ${ease}`,
        }}
      >
        <button
          onClick={onToggle}
          tabIndex={collapsed ? 0 : -1}
          className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-[#fde047]/20 text-slate-200 hover:text-[#fde047] transition-all flex items-center justify-center active:scale-95 border border-white/[0.08] flex-shrink-0"
          title="Expand workspace"
          aria-label="Expand workspace"
        >
          <span className="material-symbols-outlined text-[18px]">chevron_right</span>
        </button>

        <div className="w-5 h-[1px] bg-white/[0.08] flex-shrink-0" />

        <div className="flex-1 w-full flex flex-col items-center gap-2 overflow-y-auto scroll-hide py-1">
          {repositories.map((repo) => {
            const { name } = repoShortName(repo.repo_url);
            const initials = name.replace(/[^a-zA-Z0-9]/g, "").slice(0, 2).toUpperCase() || "RP";
            const isCurrent = currentRepoUrl === repo.repo_url;
            return (
              <button
                key={repo.id}
                tabIndex={collapsed ? 0 : -1}
                onClick={() => (isCurrent ? onToggle() : onSelectRepo(repo.repo_url))}
                title={isCurrent ? `${name} (click to expand threads)` : `Switch to ${name}`}
                aria-label={name}
                className={`w-9 h-9 rounded-full font-mono text-[10px] font-bold tracking-wider flex items-center justify-center transition-all flex-shrink-0 border ${
                  isCurrent
                    ? "bg-[#fde047]/15 text-[#fde047] border-[#fde047]/40 shadow-[0_0_16px_rgba(253,224,71,0.20)]"
                    : "bg-white/[0.04] text-slate-300/80 border-white/[0.06] hover:bg-white/[0.12] hover:text-white"
                }`}
              >
                {initials}
              </button>
            );
          })}
        </div>

        <div className="w-5 h-[1px] bg-white/[0.08] flex-shrink-0" />

        <button
          onClick={onNewThread}
          tabIndex={collapsed ? 0 : -1}
          title="New Thread"
          aria-label="New Thread"
          className="w-9 h-9 rounded-full bg-[#fde047]/12 hover:bg-[#fde047] text-[#fde047] hover:text-[#091540] border border-[#fde047]/25 transition-all flex items-center justify-center active:scale-95 flex-shrink-0"
        >
          <span className="material-symbols-outlined text-[17px]">add</span>
        </button>
      </div>

      {/* ── Expanded Panel Layer (fixed 280px inner width prevents text wrap jank during resize) ── */}
      <div
        aria-hidden={collapsed}
        className="absolute top-0 left-0 bottom-0 flex flex-col"
        style={{
          width: 280,
          opacity: collapsed ? 0 : 1,
          transform: collapsed ? "translateX(-12px)" : "translateX(0)",
          pointerEvents: collapsed ? "none" : "auto",
          transition: collapsed
            ? `opacity 150ms ease, transform 260ms ${ease}`
            : `opacity 260ms ease 90ms, transform 360ms ${ease} 40ms`,
        }}
      >
        {/* Thin repo-switching loading bar */}
        {isRepoSwitching && (
          <div className="w-full h-[2px] bg-transparent relative overflow-hidden flex-shrink-0">
            <div className="absolute top-0 bottom-0 left-0 w-1/3 bg-[#fde047] animate-shimmer" />
          </div>
        )}

        {/* Clean Header */}
        <div className="flex items-center justify-between px-5 pt-5 pb-3.5 flex-shrink-0 border-b border-white/[0.06]">
          <div className="flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-[#fde047]" />
            <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-slate-300/80 font-semibold">
              Workspace
            </span>
            {repositories.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-white/[0.06] text-[9px] font-mono text-slate-300/70">
                {repositories.length}
              </span>
            )}
          </div>
          <button
            onClick={onToggle}
            tabIndex={collapsed ? -1 : 0}
            className="w-7 h-7 rounded-full bg-white/[0.05] hover:bg-white/[0.12] text-slate-300/70 hover:text-white transition-all flex items-center justify-center active:scale-95 border border-white/[0.06]"
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
          >
            <span className="material-symbols-outlined text-[16px]">chevron_left</span>
          </button>
        </div>

        {/* Accordion Repository List */}
        <div className="flex-1 overflow-y-auto scroll-hide px-3 py-3 space-y-1.5">
          {repositories.length === 0 ? (
            <div className="flex flex-col items-center justify-center text-center py-12 opacity-60">
              <span className="material-symbols-outlined text-3xl mb-2 text-slate-400">grid_view</span>
              <p className="font-body text-xs text-slate-200 font-medium">No repositories yet</p>
            </div>
          ) : (
            repositories.map((repo) => {
              const { owner, name } = repoShortName(repo.repo_url);
              const isExpanded = expandedRepo === repo.repo_url;
              const isCurrent = currentRepoUrl === repo.repo_url;
              const repoThreads = threads.filter(t => t.repo_url === repo.repo_url);

              return (
                <div key={repo.id} className="flex flex-col">
                  {/* Repository Row */}
                  <div
                    className={`flex items-center justify-between w-full px-3.5 py-2.5 rounded-2xl transition-colors duration-200 border ${
                      isCurrent
                        ? "bg-[#fde047]/10 border-[#fde047]/20 text-[#fde047]"
                        : "border-transparent text-slate-200/85 hover:bg-white/[0.05] hover:text-white"
                    }`}
                  >
                    <button
                      onClick={() => setExpandedRepo(isExpanded ? null : repo.repo_url)}
                      tabIndex={collapsed ? -1 : 0}
                      className="flex-1 flex items-center gap-2.5 outline-none text-left min-w-0"
                      aria-expanded={isExpanded}
                      aria-label={`${name} repository`}
                    >
                      <div
                        className={`w-6 h-6 rounded-lg flex items-center justify-center flex-shrink-0 ${
                          isCurrent ? "bg-[#fde047]/15 text-[#fde047]" : "bg-white/[0.05] text-slate-400"
                        }`}
                      >
                        <span className="material-symbols-outlined text-[14px]">folder_code</span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <span className="block font-headline font-semibold text-[13px] tracking-tight truncate">
                          {name}
                        </span>
                        {owner && (
                          <span className="block font-mono text-[9px] text-slate-400/75 truncate">
                            {owner}
                          </span>
                        )}
                      </div>
                      <span
                        className={`material-symbols-outlined text-[16px] transition-transform duration-300 opacity-50 flex-shrink-0 ${
                          isExpanded ? "rotate-180" : ""
                        }`}
                      >
                        expand_more
                      </span>
                    </button>

                    {!isCurrent && (
                      <button
                        onClick={() => onSelectRepo(repo.repo_url)}
                        tabIndex={collapsed ? -1 : 0}
                        title="Switch to this repository"
                        aria-label={`Switch to ${name}`}
                        className="ml-1.5 w-6 h-6 rounded-full bg-white/[0.06] hover:bg-[#fde047] hover:text-[#091540] text-slate-300/70 flex items-center justify-center transition-all shrink-0"
                      >
                        <span className="material-symbols-outlined text-[13px]">play_arrow</span>
                      </button>
                    )}
                  </div>

                  {/* Nested Threads — smooth CSS grid row accordion */}
                  <div
                    className="grid transition-all duration-300 ease-out"
                    style={{
                      gridTemplateRows: isExpanded ? "1fr" : "0fr",
                      opacity: isExpanded ? 1 : 0,
                    }}
                  >
                    <div className="overflow-hidden">
                      <div className="relative ml-5 mt-1.5 pl-3.5 py-1 space-y-1 border-l border-white/[0.08]">
                        {loadingThreads ? (
                          <div className="flex flex-col gap-2 py-2">
                            {[1, 2].map(i => (
                              <div key={i} className="h-6 w-28 rounded-full bg-white/[0.06] animate-pulse" />
                            ))}
                          </div>
                        ) : repoThreads.length === 0 ? (
                          <p className="py-2 px-2 text-slate-400/60 font-body text-[11px] italic">
                            No threads yet
                          </p>
                        ) : (
                          repoThreads.map((thread) => {
                            const isActive = currentThreadId === thread.id;
                            return (
                              <div key={thread.id} className="relative group/thread">
                                {renamingId === thread.id ? (
                                  <RenameInput
                                    thread={thread}
                                    onSave={onRenameThread}
                                    onCancel={() => setRenamingId(null)}
                                  />
                                ) : (
                                  <button
                                    onClick={() => onSelectThread(thread)}
                                    tabIndex={collapsed ? -1 : 0}
                                    aria-label={`Thread: ${thread.title}`}
                                    aria-current={isActive ? "true" : undefined}
                                    className={`w-full text-left px-3 py-1.5 rounded-full transition-colors duration-200 relative flex items-center gap-2 ${
                                      isActive
                                        ? "bg-[#fde047]/12 text-[#fde047] font-semibold border border-[#fde047]/20"
                                        : "text-slate-300/75 hover:text-white hover:bg-white/[0.05] font-medium border border-transparent"
                                    }`}
                                  >
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full flex-shrink-0 transition-all ${
                                        isActive
                                          ? "bg-[#fde047] shadow-[0_0_8px_rgba(253,224,71,0.8)]"
                                          : "bg-white/20 group-hover/thread:bg-white/50"
                                      }`}
                                    />
                                    <span className="text-[12px] truncate pr-10 relative z-10">
                                      {thread.title}
                                    </span>

                                    {/* Hover Actions */}
                                    <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5 opacity-0 group-hover/thread:opacity-100 transition-opacity bg-[#081238]/85 backdrop-blur-md rounded-full px-1 py-0.5 z-20 border border-white/[0.08]">
                                      <span
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setRenamingId(thread.id);
                                        }}
                                        role="button"
                                        tabIndex={0}
                                        aria-label="Rename thread"
                                        onKeyDown={e => { if (e.key === "Enter") { setRenamingId(thread.id); }}}
                                        className="material-symbols-outlined text-[13px] p-1 rounded-full hover:bg-white/10 hover:text-white text-slate-300/75 transition-colors cursor-pointer"
                                      >edit</span>
                                      {confirmDelete === thread.id ? (
                                        <>
                                          <span
                                            onClick={(e) => { e.stopPropagation(); onDeleteThread(thread.id); setConfirmDelete(null); }}
                                            role="button"
                                            tabIndex={0}
                                            aria-label="Confirm delete"
                                            className="material-symbols-outlined text-[13px] p-1 rounded-full hover:bg-red-500/20 text-red-400 transition-colors cursor-pointer"
                                          >check_circle</span>
                                          <span
                                            onClick={(e) => { e.stopPropagation(); setConfirmDelete(null); }}
                                            role="button"
                                            tabIndex={0}
                                            aria-label="Cancel delete"
                                            className="material-symbols-outlined text-[13px] p-1 rounded-full hover:bg-white/10 text-slate-300/75 transition-colors cursor-pointer"
                                          >close</span>
                                        </>
                                      ) : (
                                        <span
                                          onClick={(e) => { e.stopPropagation(); setConfirmDelete(thread.id); }}
                                          role="button"
                                          tabIndex={0}
                                          aria-label="Delete thread"
                                          className="material-symbols-outlined text-[13px] p-1 rounded-full hover:bg-red-500/15 hover:text-red-400 text-slate-300/75 transition-colors cursor-pointer"
                                        >delete</span>
                                      )}
                                    </div>
                                  </button>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* New Thread — Cobalt Bust frosted capsule */}
        <div className="p-3.5 flex-shrink-0 mt-auto border-t border-white/[0.06]">
          <button
            onClick={onNewThread}
            tabIndex={collapsed ? -1 : 0}
            aria-label="New Thread"
            className="w-full text-[#fde047] hover:text-[#091540] bg-[#fde047]/10 hover:bg-[#fde047] font-headline font-bold tracking-[0.12em] uppercase text-[10px] rounded-full py-2.5 flex items-center justify-center gap-1.5 transition-colors duration-200 active:scale-[0.98] border border-[#fde047]/25"
          >
            <span className="material-symbols-outlined text-[15px]">add</span>
            New Thread
          </button>
        </div>
      </div>
    </div>
  );
}
