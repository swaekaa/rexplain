/**
 * WorkspaceSidebar.jsx
 * --------------------
 * Persistent workspace sidebar in adaptive frosted liquid glass.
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
        className="w-full bg-[var(--bg-subtle)] border border-[var(--accent-border)] rounded-full px-3.5 py-1.5 text-primary font-body text-[12px] font-medium focus:outline-none focus:border-[var(--accent)] shadow-inner"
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
      className="relative flex-shrink-0 mx-3.5 mb-4 mt-[4.5rem] backdrop-blur-2xl overflow-hidden z-20 border"
      style={{
        width: collapsed ? 58 : 280,
        minWidth: collapsed ? 58 : 280,
        height: "calc(100% - 5.5rem)",
        borderRadius: collapsed ? 29 : 36,
        background: "var(--sidebar-bg)",
        borderColor: "var(--border-default)",
        boxShadow: "var(--capsule-shadow)",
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
          className="w-9 h-9 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--accent-soft)] text-secondary hover:text-[var(--accent)] transition-all flex items-center justify-center active:scale-95 border border-[var(--border-default)] flex-shrink-0"
          title="Expand workspace"
          aria-label="Expand workspace"
        >
          <span className="material-symbols-outlined text-[18px]">chevron_right</span>
        </button>

        <div className="w-5 h-[1px] bg-[var(--border-default)] flex-shrink-0" />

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
                    ? "bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent-border)] shadow-sm"
                    : "bg-[var(--bg-subtle)] text-secondary border-[var(--border-default)] hover:bg-[var(--bg-surface-alt)] hover:text-primary"
                }`}
              >
                {initials}
              </button>
            );
          })}
        </div>

        <div className="w-5 h-[1px] bg-[var(--border-default)] flex-shrink-0" />

        <button
          onClick={onNewThread}
          tabIndex={collapsed ? 0 : -1}
          title="New Thread"
          aria-label="New Thread"
          className="w-9 h-9 rounded-full bg-[var(--accent-soft)] hover:bg-[var(--accent)] text-[var(--accent)] hover:text-[var(--accent-fg)] border border-[var(--accent-border)] transition-all flex items-center justify-center active:scale-95 flex-shrink-0"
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
            <div className="absolute top-0 bottom-0 left-0 w-1/3 bg-[var(--accent)] animate-shimmer" />
          </div>
        )}

        {/* Clean Header */}
        <div className="flex items-center justify-between px-5 pt-5 pb-3.5 flex-shrink-0 border-b border-[var(--border-default)]">
          <div className="flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
            <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-secondary font-semibold">
              Workspace
            </span>
            {repositories.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[9px] font-mono text-secondary">
                {repositories.length}
              </span>
            )}
          </div>
          <button
            onClick={onToggle}
            tabIndex={collapsed ? -1 : 0}
            className="w-7 h-7 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-surface-alt)] text-secondary hover:text-primary transition-all flex items-center justify-center active:scale-95 border border-[var(--border-default)]"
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
              <span className="material-symbols-outlined text-3xl mb-2 text-tertiary">grid_view</span>
              <p className="font-body text-xs text-secondary font-medium">No repositories yet</p>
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
                        ? "bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent)]"
                        : "border-transparent text-secondary hover:bg-[var(--bg-subtle)] hover:text-primary"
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
                          isCurrent ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "bg-[var(--bg-subtle)] text-tertiary"
                        }`}
                      >
                        <span className="material-symbols-outlined text-[14px]">folder_code</span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <span className="block font-headline font-semibold text-[13px] tracking-tight truncate">
                          {name}
                        </span>
                        {owner && (
                          <span className="block font-mono text-[9px] text-tertiary truncate">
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
                        className="ml-1.5 w-6 h-6 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--accent)] hover:text-[var(--accent-fg)] text-secondary flex items-center justify-center transition-all shrink-0"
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
                      <div className="relative ml-5 mt-1.5 pl-3.5 py-1 space-y-1 border-l border-[var(--border-default)]">
                        {loadingThreads ? (
                          <div className="flex flex-col gap-2 py-2">
                            {[1, 2].map(i => (
                              <div key={i} className="h-6 w-28 rounded-full bg-[var(--bg-subtle)] animate-pulse" />
                            ))}
                          </div>
                        ) : repoThreads.length === 0 ? (
                          <p className="py-2 px-2 text-tertiary font-body text-[11px] italic">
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
                                        ? "bg-[var(--accent-soft)] text-[var(--accent)] font-semibold border border-[var(--accent-border)]"
                                        : "text-secondary hover:text-primary hover:bg-[var(--bg-subtle)] font-medium border border-transparent"
                                    }`}
                                  >
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full flex-shrink-0 transition-all ${
                                        isActive
                                          ? "bg-[var(--accent)] shadow-[0_0_8px_var(--accent)]"
                                          : "bg-[var(--border-strong)] group-hover/thread:bg-[var(--text-secondary)]"
                                      }`}
                                    />
                                    <span className="text-[12px] truncate pr-10 relative z-10">
                                      {thread.title}
                                    </span>

                                    {/* Hover Actions */}
                                    <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5 opacity-0 group-hover/thread:opacity-100 transition-opacity bg-[var(--bg-surface)] backdrop-blur-md rounded-full px-1 py-0.5 z-20 border border-[var(--border-default)]">
                                      <span
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setRenamingId(thread.id);
                                        }}
                                        role="button"
                                        tabIndex={0}
                                        aria-label="Rename thread"
                                        onKeyDown={e => { if (e.key === "Enter") { setRenamingId(thread.id); }}}
                                        className="material-symbols-outlined text-[13px] p-1 rounded-full hover:bg-[var(--bg-subtle)] hover:text-primary text-secondary transition-colors cursor-pointer"
                                      >edit</span>
                                      {confirmDelete === thread.id ? (
                                        <>
                                          <span
                                            onClick={(e) => { e.stopPropagation(); onDeleteThread(thread.id); setConfirmDelete(null); }}
                                            role="button"
                                            tabIndex={0}
                                            aria-label="Confirm delete"
                                            className="material-symbols-outlined text-[13px] p-1 rounded-full hover:bg-red-500/20 text-red-500 transition-colors cursor-pointer"
                                          >check_circle</span>
                                          <span
                                            onClick={(e) => { e.stopPropagation(); setConfirmDelete(null); }}
                                            role="button"
                                            tabIndex={0}
                                            aria-label="Cancel delete"
                                            className="material-symbols-outlined text-[13px] p-1 rounded-full hover:bg-[var(--bg-subtle)] text-secondary transition-colors cursor-pointer"
                                          >close</span>
                                        </>
                                      ) : (
                                        <span
                                          onClick={(e) => { e.stopPropagation(); setConfirmDelete(thread.id); }}
                                          role="button"
                                          tabIndex={0}
                                          aria-label="Delete thread"
                                          className="material-symbols-outlined text-[13px] p-1 rounded-full hover:bg-red-500/15 hover:text-red-500 text-secondary transition-colors cursor-pointer"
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

        {/* New Thread capsule */}
        <div className="p-3.5 flex-shrink-0 mt-auto border-t border-[var(--border-default)]">
          <button
            onClick={onNewThread}
            tabIndex={collapsed ? -1 : 0}
            aria-label="New Thread"
            className="w-full text-[var(--accent)] hover:text-[var(--accent-fg)] bg-[var(--accent-soft)] hover:bg-[var(--accent)] font-headline font-bold tracking-[0.12em] uppercase text-[10px] rounded-full py-2.5 flex items-center justify-center gap-1.5 transition-colors duration-200 active:scale-[0.98] border border-[var(--accent-border)]"
          >
            <span className="material-symbols-outlined text-[15px]">add</span>
            New Thread
          </button>
        </div>
      </div>
    </div>
  );
}
