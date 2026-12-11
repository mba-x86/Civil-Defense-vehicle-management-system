# REPORT-architecture (saved by orchestrator from the agent's final message)
tsc clean; 5 new test files (tests/architecture-*.test.ts, 107 tests). `next build` in scratch copy never completed (Turbopack rejected node_modules junction) → no bundle-size/Lighthouse numbers.

Medium
- ARCH-01 addPhoto runs removeObjects([path]) on ANY error (limit, 23505 unique path, RLS): resubmitting a linked photo's path deletes its file (row stays → broken photo). Fix: only remove when no vehicle_photos row references the path.
- ARCH-02 login throttle is check-then-act: parallel burst passes loginWait before any failure is counted. Fix: increment before verifyPassword, decrement on success.
- ARCH-03 login can exhaust DB pool: bcrypt cost 12 (~0.25 s) holds a pooled connection (max 10); ~10 concurrent POSTs starve the app. Fix: cap concurrent verifications / dedicated pool.
- ARCH-04 lockout DoS and trusted headers: email budget (20/15 min) locks even the correct password; cf-connecting-ip/x-forwarded-for trusted blindly (through Caddy cf-connecting-ip is client-controlled); with no header all clients share ip:unknown (30 failures lock everyone).
- ARCH-05 no error boundary above app/(app)/layout.tsx (DB outage → bare Next 500). Fix: app/error.tsx + app/global-error.tsx.
- ARCH-06 HSTS with local CA: if data/caddy regenerated, devices get unbypassable cert error; /ca.crt upgraded to https by browser. Fix: HSTS only from Caddy on a real-cert hostname.
- ARCH-07 migration 0016 repairs data automatically although its comment says review first. Fix: raise listing drifted vehicles / explicit script.
Low
- ARCH-08 putObject needs hard-link support (exFAT/some SMB/NFS → 500). Fallback to writeFile wx.
- ARCH-09 upload retry after lost response gets 409 → UI says failed.
- ARCH-10 login timing leaks email existence while cost-6 hashes remain (dummy is cost 12).
- ARCH-11 failed saveUser returns plaintext password in state.values, re-rendered into DOM.
- ARCH-12 reflected ?error= text in callouts (escaped; spoofable official-looking message).
- ARCH-13 --tx3 #808894 on white 3.58:1 fails AA for 12 px text; lightbox has no focus trap.
- ARCH-14 getLetter runs twice per page; blob URLs never revoked; sw.js static-v1 cache never evicts.
Info
- ARCH-15 admin-only guards in nested layouts aren't re-run on client navigation (safe only because RLS returns no rows).
- ARCH-16 report vs dashboard overdue sort order (business question).
Verified working: path resolver rejects 16 traversal forms; signed-URL helpers hour-aligned and bound to action/path/expiry; file GET/PUT status codes + magic bytes; zod limits match DB checks incl. Arabic digits; report scoping, 30-day window, CSV formula neutralisation; proxy.ts follows Next 16 conventions; sw.js caches no pages.
Cross-area: UserForm note says sessions end "within minutes" but they end immediately (migration 0009).
