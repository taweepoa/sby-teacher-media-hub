/* =====================================================================
   SBY Cloud Sync & Unified Navigation SDK (vs-cloud-sync.js)
   โรงเรียนส่วนบุญโญปถัมภ์ ลำพูน | พัฒนาระบบโดย ครูทวีป นวคุณานนท์
   - เชื่อมโยงระบบยืนยันตัวตน Google Sign-In (@sby.ac.th + รายชื่อครูอนุมัติ)
   - ซิงค์ข้อมูลโรงเรียนและรายชื่อนักเรียนส่วนกลาง (Master Roster Bridge) เข้าสู่ทั้ง 9 แอป
   - บันทึกข้อมูลขึ้น Cloudflare D1 อัตโนมัติ (Offline-First + Real-time Cloud Sync)
   - แสดงแถบนำทางส่วนกลาง (SBY Portal Bar) เพื่อสลับไปมาระหว่างสื่อทั้ง 9 ระบบได้ทันที
   ===================================================================== */
(function () {
    'use strict';

    const TOKEN_KEY = 'sby_media_hub.auth_token.v1';
    const USER_KEY = 'sby_media_hub.auth_user.v1';
    const MASTER_ROSTER_KEY = 'sby_media_hub.master_roster.v1';

    const APPS_META = [
        { id: 'vs-random-picker', slug: 'wheel', name: 'วงล้อสุ่มรายชื่อนักเรียน', short: 'วงล้อสุ่มชื่อ', icon: 'fa-dharmachakra', color: '#e11d48', path: '/apps/wheel/index.html' },
        { id: 'vs-class-points', slug: 'class-points', name: 'กระดานแต้มพฤติกรรมห้องเรียน', short: 'แต้มพฤติกรรม', icon: 'fa-star', color: '#0284c7', path: '/apps/class-points/index.html' },
        { id: 'vs-millionaire-quiz', slug: 'millionaire', name: 'เกมเศรษฐีตอบคำถามหน้าชั้นเรียน', short: 'เกมเศรษฐี', icon: 'fa-trophy', color: '#4f46e5', path: '/apps/millionaire/index.html' },
        { id: 'vs-memory-game', slug: 'memory', name: 'เกมจับคู่ความจำและทายใจ', short: 'เกมจับคู่ความจำ', icon: 'fa-clone', color: '#9333ea', path: '/apps/memory/index.html' },
        { id: 'vs-snake-ladder-quiz', slug: 'snake-ladder', name: 'เกมบันไดงูตอบคำถามหน้าชั้นเรียน', short: 'เกมบันไดงู', icon: 'fa-dice', color: '#16a34a', path: '/apps/snake-ladder/index.html' },
        { id: 'vs-buzzer', slug: 'buzzer', name: 'ระบบกดปุ่มตอบเร็ว (Buzzer)', short: 'กดปุ่มตอบเร็ว', icon: 'fa-bell', color: '#ea580c', path: '/apps/buzzer/index.html' },
        { id: 'vs-classroom-timer', slug: 'timer', name: 'นาฬิกาจับเวลาหน้าชั้นเรียน', short: 'นาฬิกาจับเวลา', icon: 'fa-stopwatch', color: '#0d9488', path: '/apps/timer/index.html' },
        { id: 'vs-bingo-maker', slug: 'bingo', name: 'เกมบิงโกคำศัพท์และสร้างการ์ดอัตโนมัติ', short: 'บิงโกคำศัพท์', icon: 'fa-table-cells', color: '#db2777', path: '/apps/bingo/index.html' },
        { id: 'vs-team-quiz', slug: 'team-quiz', name: 'เกมตอบคำถามแข่งขันแบบทีม', short: 'ตอบคำถามแบบทีม', icon: 'fa-people-arrows', color: '#b91c1c', path: '/apps/team-quiz/index.html' },
    ];

    function getAuth() {
        try {
            const token = localStorage.getItem(TOKEN_KEY) || '';
            const user = JSON.parse(localStorage.getItem(USER_KEY) || 'null');
            return { token, user };
        } catch (e) {
            return { token: '', user: null };
        }
    }

    function getMasterRosterLocal() {
        try {
            return JSON.parse(localStorage.getItem(MASTER_ROSTER_KEY) || 'null');
        } catch (e) {
            return null;
        }
    }

    function saveMasterRosterLocal(roster) {
        try {
            localStorage.setItem(MASTER_ROSTER_KEY, JSON.stringify(roster));
        } catch (e) { /* ignore */ }
    }

    function detectCurrentApp() {
        if (window.Store && Store.data && Store.data.app) {
            const found = APPS_META.find((a) => a.id === Store.data.app);
            if (found) return found;
        }
        const p = location.pathname;
        return APPS_META.find((a) => p.includes(`/apps/${a.slug}/`)) || APPS_META[0];
    }

    /* =====================================================================
       แปลงข้อมูลโรงเรียนและรายชื่อนักเรียนส่วนกลางเข้าสู่โครงสร้างของแต่ละแอป
       ===================================================================== */
    function applyMasterRosterToApp(appId, d, roster) {
        if (!d || !roster) return false;
        let changed = false;

        // 1. ซิงค์ข้อมูลโรงเรียนและชื่อครูผู้สอน
        const sp = roster.schoolProfile || {};
        if (d.school && typeof d.school === 'object') {
            const mapFields = {
                name: sp.name || 'โรงเรียนส่วนบุญโญปถัมภ์ ลำพูน',
                agency: sp.agency || 'สำนักงานเขตพื้นที่การศึกษามัธยมศึกษาลำปาง ลำพูน',
                academicYear: sp.academicYear || String(new Date().getFullYear() + 543),
                semester: sp.semester || '1',
                director: sp.director || '',
                teacherName: sp.teacherName || '',
                teacherPosition: sp.teacherPosition || '',
                reporterName: sp.teacherName || '',
                reporterPosition: sp.teacherPosition || '',
                reporter: sp.teacherName || '',
                reporterPos: sp.teacherPosition || '',
            };
            Object.keys(mapFields).forEach((k) => {
                if (k in d.school && mapFields[k] && !d.school[k]) {
                    d.school[k] = mapFields[k];
                    changed = true;
                }
            });
            // บังคับอัปเดตชื่อโรงเรียนหากยังว่าง
            if (!d.school.name) {
                d.school.name = 'โรงเรียนส่วนบุญโญปถัมภ์ ลำพูน';
                changed = true;
            }
        }

        if (!Array.isArray(roster.classes)) return changed;
        const classes = roster.classes;

        // 2. ซิงค์รายชื่อนักเรียนเข้าแอป "วงล้อสุ่มรายชื่อนักเรียน" (vs-random-picker)
        // ซิงค์ครบทุกห้อง + รหัสนักเรียน (code) และลบห้องเรียนที่ไม่มีในฐานข้อมูลกลางออก (คงรายการกำหนดเอง custom ไว้)
        if (appId === 'vs-random-picker' && Array.isArray(d.lists)) {
            const customLists = d.lists.filter((l) => l && l.kind === 'custom');
            const prevClassLists = d.lists.filter((l) => l && l.kind !== 'custom');
            const usedPrevIds = new Set();
            const syncedClassLists = [];

            classes.forEach((cls) => {
                if (!cls || !cls.id || !cls.name) return;
                const existing = prevClassLists.find((l) => l.id === cls.id)
                    || prevClassLists.find((l) => !usedPrevIds.has(l.id) && l.name === cls.name);
                if (existing) usedPrevIds.add(existing.id);

                const prevItemMap = new Map();
                if (existing && Array.isArray(existing.items)) {
                    existing.items.forEach((it) => {
                        if (it && it.id) prevItemMap.set(String(it.id), it);
                    });
                }

                if (existing && existing.id !== cls.id) {
                    if (d.wheel && d.wheel.removed && d.wheel.removed[existing.id]) {
                        d.wheel.removed[cls.id] = d.wheel.removed[existing.id];
                        delete d.wheel.removed[existing.id];
                    }
                    if (d.wheel && d.wheel.round && d.wheel.round[existing.id]) {
                        d.wheel.round[cls.id] = d.wheel.round[existing.id];
                        delete d.wheel.round[existing.id];
                    }
                    if (d.currentListId === existing.id) d.currentListId = cls.id;
                }

                const mappedItems = (cls.students || []).map((s, idx) => {
                    const sid = s.id || `s_${cls.id}_${idx + 1}`;
                    const prev = prevItemMap.get(String(sid));
                    return {
                        id: sid,
                        no: s.no != null && s.no !== '' ? Number(s.no) : idx + 1,
                        code: s.code != null ? String(s.code).trim() : '',
                        prefix: s.prefix || '',
                        firstName: s.firstName || '',
                        lastName: s.lastName || '',
                        nick: s.nick || '',
                        gender: s.gender || '',
                        weight: prev ? (Number(prev.weight) || 1) : (Number(s.weight) || 1),
                        active: prev ? (prev.active !== false) : (s.active !== false),
                        kind: 'class',
                    };
                });

                syncedClassLists.push({
                    id: cls.id,
                    kind: 'class',
                    name: cls.name,
                    note: cls.note || '',
                    items: mappedItems,
                });
            });

            const nextLists = [...syncedClassLists, ...customLists];
            const validListIds = new Set(nextLists.map((l) => l.id));

            if (JSON.stringify(d.lists) !== JSON.stringify(nextLists)) {
                d.lists = nextLists;
                changed = true;
            }
            if (d.wheel && d.wheel.removed) {
                Object.keys(d.wheel.removed).forEach((lid) => {
                    if (!validListIds.has(lid)) {
                        delete d.wheel.removed[lid];
                        changed = true;
                    }
                });
            }
            if (d.wheel && d.wheel.round) {
                Object.keys(d.wheel.round).forEach((lid) => {
                    if (!validListIds.has(lid)) {
                        delete d.wheel.round[lid];
                        changed = true;
                    }
                });
            }
            if (!validListIds.has(d.currentListId)) {
                d.currentListId = d.lists[0] ? d.lists[0].id : '';
                changed = true;
            }
        }

        // 3. ซิงค์รายชื่อนักเรียนเข้าแอป "กระดานแต้มพฤติกรรมห้องเรียน" (vs-class-points)
        // ซิงค์ครบทุกห้อง + รหัสนักเรียน (code) และลบห้องเรียนที่ไม่มีในฐานข้อมูลกลางออก
        if (appId === 'vs-class-points' && Array.isArray(d.classes) && Array.isArray(d.students)) {
            const prevClasses = d.classes;
            const prevStudentById = new Map();
            d.students.forEach((s) => {
                if (s && s.id) prevStudentById.set(String(s.id), s);
            });

            const usedPrevIds = new Set();
            const nextClasses = [];
            const nextStudents = [];

            classes.forEach((cls) => {
                if (!cls || !cls.id || !cls.name) return;
                const existingCls = prevClasses.find((c) => c.id === cls.id)
                    || prevClasses.find((c) => !usedPrevIds.has(c.id) && c.name === cls.name);
                if (existingCls) usedPrevIds.add(existingCls.id);

                if (existingCls && existingCls.id !== cls.id && d.settings && d.settings.classId === existingCls.id) {
                    d.settings.classId = cls.id;
                    changed = true;
                }

                const groups = existingCls && Array.isArray(existingCls.groups) && existingCls.groups.length
                    ? existingCls.groups
                    : (Array.isArray(cls.groups) ? cls.groups : []);

                nextClasses.push({
                    id: cls.id,
                    name: cls.name,
                    groups,
                });

                (cls.students || []).forEach((s, idx) => {
                    const sid = s.id || `s_${cls.id}_${idx + 1}`;
                    const prevStu = prevStudentById.get(String(sid));
                    const avatar = prevStu && prevStu.avatar != null
                        ? Number(prevStu.avatar)
                        : (s.avatar != null && s.avatar !== '' ? Number(s.avatar) : (idx % 12));
                    nextStudents.push({
                        id: sid,
                        classId: cls.id,
                        no: s.no != null && s.no !== '' ? Number(s.no) : idx + 1,
                        code: s.code != null ? String(s.code).trim() : '',
                        prefix: s.prefix || '',
                        firstName: s.firstName || '',
                        lastName: s.lastName || '',
                        nick: s.nick || '',
                        avatar,
                    });
                });
            });

            const validClassIds = new Set(nextClasses.map((c) => c.id));
            const validStudentIds = new Set(nextStudents.map((s) => s.id));
            nextClasses.forEach((c) => {
                if (Array.isArray(c.groups)) {
                    c.groups = c.groups.map((g) => Object.assign({}, g, {
                        members: Array.isArray(g.members) ? g.members.filter((id) => validStudentIds.has(id)) : [],
                    }));
                }
            });

            if (JSON.stringify(d.classes) !== JSON.stringify(nextClasses) || JSON.stringify(d.students) !== JSON.stringify(nextStudents)) {
                d.classes = nextClasses;
                d.students = nextStudents;
                changed = true;
            }
            if (d.settings && !validClassIds.has(d.settings.classId)) {
                d.settings.classId = nextClasses[0] ? nextClasses[0].id : '';
                changed = true;
            }
        }

        // 4. ซิงค์รายชื่อผู้เล่นเข้าแอป "เกมเศรษฐีตอบคำถามหน้าชั้นเรียน" (vs-millionaire-quiz)
        if (appId === 'vs-millionaire-quiz' && Array.isArray(d.players)) {
            if (d.players.length === 0 && classes.length > 0) {
                classes.forEach((cls) => {
                    (cls.students || []).forEach((s, idx) => {
                        const fullName = `${s.prefix || ''}${s.firstName || ''}${s.lastName ? ' ' + s.lastName : ''}`.trim();
                        if (fullName) {
                            d.players.push({
                                id: s.id || `p_${cls.id}_${idx + 1}`,
                                name: fullName,
                                className: cls.name,
                                type: 'single',
                            });
                            changed = true;
                        }
                    });
                });
            }
        }

        return changed;
    }

    /* =====================================================================
       สร้างแถบนำทางส่วนกลาง (SBY Portal Floating Top Ribbon)
       ===================================================================== */
    let statusBadgeEl = null;

    function setSyncState(state, text) {
        if (!statusBadgeEl) return;
        const states = {
            synced: { icon: 'fa-cloud-check', color: '#10b981', bg: 'rgba(16,185,129,0.14)', label: text || 'บันทึกออนไลน์แล้ว' },
            syncing: { icon: 'fa-arrows-rotate fa-spin', color: '#f59e0b', bg: 'rgba(245,158,11,0.16)', label: text || 'กำลังซิงค์ข้อมูล...' },
            local: { icon: 'fa-laptop-file', color: '#94a3b8', bg: 'rgba(148,163,184,0.16)', label: text || 'บันทึกในเครื่อง (ออฟไลน์)' },
            error: { icon: 'fa-triangle-exclamation', color: '#ef4444', bg: 'rgba(239,68,68,0.16)', label: text || 'ซิงค์ไม่สำเร็จ (เก็บในเครื่องแล้ว)' },
        };
        const st = states[state] || states.local;
        statusBadgeEl.style.background = st.bg;
        statusBadgeEl.style.color = st.color;
        statusBadgeEl.innerHTML = `<i class="fas ${st.icon}"></i><span>${st.label}</span>`;
    }

    function injectPortalRibbon(currentApp) {
        if (document.getElementById('sby-portal-ribbon')) return;

        const style = document.createElement('style');
        style.textContent = `
            :root {
                --sby-ribbon-h: 42px;
            }
            body.sby-has-ribbon {
                padding-top: var(--sby-ribbon-h);
            }
            body.sby-has-ribbon .app-shell {
                min-height: calc(100vh - var(--sby-ribbon-h));
            }
            body.sby-has-ribbon .app-sidebar {
                top: var(--sby-ribbon-h) !important;
                height: calc(100vh - var(--sby-ribbon-h));
            }
            body.sby-has-ribbon .app-topbar {
                top: var(--sby-ribbon-h) !important;
            }
            body.sby-has-ribbon .sb-backdrop {
                top: var(--sby-ribbon-h) !important;
            }
            #sby-portal-ribbon {
                background: linear-gradient(90deg, #001a66 0%, #002899 60%, #1e3a8a 100%);
                color: #ffffff;
                font-family: 'Sarabun', sans-serif;
                font-size: 13px;
                height: var(--sby-ribbon-h);
                padding: 0 14px;
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 10px;
                box-shadow: 0 2px 8px rgba(0,0,0,0.22);
                position: fixed;
                top: 0;
                left: 0;
                right: 0;
                z-index: 1050;
                user-select: none;
            }
            #sby-portal-ribbon .sby-rb-left {
                display: flex;
                align-items: center;
                gap: 8px;
                min-width: 0;
                flex: 1 1 auto;
            }
            #sby-portal-ribbon .sby-rb-right {
                display: flex;
                align-items: center;
                gap: 8px;
                flex-shrink: 0;
            }
            #sby-portal-ribbon .sby-home-btn {
                display: inline-flex;
                align-items: center;
                gap: 7px;
                background: rgba(255,255,255,0.16);
                color: #ffffff;
                text-decoration: none;
                padding: 4px 11px;
                border-radius: 7px;
                font-weight: 700;
                white-space: nowrap;
                flex-shrink: 0;
                transition: background 0.18s ease, transform 0.15s ease;
                border: 1px solid rgba(255,255,255,0.26);
            }
            #sby-portal-ribbon .sby-home-btn:hover {
                background: rgba(255,255,255,0.28);
                color: #ffffff;
                transform: translateY(-1px);
            }
            #sby-portal-ribbon .sby-home-btn img {
                width: 20px;
                height: 20px;
                object-fit: contain;
                background: #fff;
                border-radius: 50%;
                padding: 1px;
            }
            /* ปุ่ม Dropdown สลับโปรแกรม (App Launcher) */
            #sby-portal-ribbon .sby-launcher-btn {
                display: inline-flex;
                align-items: center;
                gap: 7px;
                background: rgba(255,255,255,0.14);
                color: #ffffff;
                border: 1px solid rgba(255,255,255,0.28);
                padding: 3px 10px 3px 8px;
                border-radius: 8px;
                font-family: 'Sarabun', sans-serif;
                font-size: 13px;
                font-weight: 700;
                line-height: 1.2;
                cursor: pointer;
                min-width: 0;
                max-width: 340px;
                transition: background 0.16s ease, color 0.16s ease, box-shadow 0.16s ease;
                box-sizing: border-box;
            }
            #sby-portal-ribbon .sby-launcher-btn:hover {
                background: rgba(255,255,255,0.24);
                color: #ffffff;
            }
            #sby-portal-ribbon .sby-launcher-btn.open {
                background: #ffffff;
                color: #001a66;
                border-color: #ffffff;
                box-shadow: 0 2px 8px rgba(0,0,0,0.22);
            }
            #sby-portal-ribbon .sby-launcher-grip {
                font-size: 13px;
                opacity: 0.9;
                flex-shrink: 0;
            }
            #sby-portal-ribbon .sby-launcher-cur-ic {
                width: 22px;
                height: 22px;
                border-radius: 6px;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                color: #ffffff;
                font-size: 11px;
                flex-shrink: 0;
                box-shadow: 0 1px 3px rgba(0,0,0,0.22);
            }
            #sby-portal-ribbon .sby-launcher-cur-name {
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
                min-width: 0;
            }
            #sby-portal-ribbon .sby-launcher-count {
                font-size: 11px;
                font-weight: 700;
                padding: 1px 6px;
                border-radius: 99px;
                background: rgba(255,255,255,0.2);
                color: #ffffff;
                white-space: nowrap;
                flex-shrink: 0;
            }
            #sby-portal-ribbon .sby-launcher-btn.open .sby-launcher-count {
                background: #e0e7ff;
                color: #1e3a8a;
            }
            #sby-portal-ribbon .sby-launcher-caret {
                font-size: 11px;
                opacity: 0.85;
                flex-shrink: 0;
                transition: transform 0.18s ease;
            }
            #sby-portal-ribbon .sby-launcher-btn.open .sby-launcher-caret {
                transform: rotate(180deg);
            }
            /* แผงตารางการ์ดเลือกสื่อการสอน (App Launcher Panel) */
            #sby-launcher-panel {
                position: fixed;
                top: calc(var(--sby-ribbon-h) + 6px);
                left: 14px;
                width: 600px;
                max-width: calc(100vw - 24px);
                max-height: calc(100vh - var(--sby-ribbon-h) - 18px);
                background: #ffffff;
                color: #0f172a;
                border: 1px solid #cbd5e1;
                border-radius: 14px;
                box-shadow: 0 18px 42px rgba(15, 23, 42, 0.24), 0 4px 12px rgba(15, 23, 42, 0.1);
                z-index: 1060;
                font-family: 'Sarabun', sans-serif;
                display: none;
                flex-direction: column;
                overflow: hidden;
                box-sizing: border-box;
                user-select: none;
            }
            #sby-launcher-panel.open {
                display: flex;
                animation: sbyLauncherDrop 0.14s ease-out;
            }
            @keyframes sbyLauncherDrop {
                from { opacity: 0; transform: translateY(-6px) scale(0.99); }
                to { opacity: 1; transform: translateY(0) scale(1); }
            }
            #sby-launcher-panel * {
                box-sizing: border-box;
            }
            #sby-launcher-panel .sby-lp-head {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 10px;
                padding: 11px 14px;
                background: #f8fafc;
                border-bottom: 1px solid #e2e8f0;
                flex-shrink: 0;
                flex-wrap: wrap;
            }
            #sby-launcher-panel .sby-lp-title {
                display: inline-flex;
                align-items: center;
                gap: 8px;
                font-size: 14px;
                font-weight: 800;
                color: #001a66;
            }
            #sby-launcher-panel .sby-lp-total {
                font-size: 11.5px;
                font-weight: 700;
                padding: 2px 8px;
                border-radius: 99px;
                background: #dbeafe;
                color: #1d4ed8;
            }
            #sby-launcher-panel .sby-lp-search-wrap {
                position: relative;
                flex: 1 1 180px;
                max-width: 240px;
            }
            #sby-launcher-panel .sby-lp-search-wrap i {
                position: absolute;
                left: 10px;
                top: 50%;
                transform: translateY(-50%);
                color: #64748b;
                font-size: 12px;
                pointer-events: none;
            }
            #sby-launcher-panel .sby-lp-search {
                width: 100%;
                padding: 5px 10px 5px 30px;
                border: 1px solid #cbd5e1;
                border-radius: 8px;
                font-family: 'Sarabun', sans-serif;
                font-size: 13px;
                color: #0f172a;
                background: #ffffff;
                outline: none;
                transition: border-color 0.15s ease, box-shadow 0.15s ease;
            }
            #sby-launcher-panel .sby-lp-search:focus {
                border-color: #2563eb;
                box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.14);
            }
            #sby-launcher-panel .sby-lp-grid {
                display: grid;
                grid-template-columns: repeat(3, minmax(0, 1fr));
                gap: 8px;
                padding: 12px;
                overflow-y: auto;
                flex: 1 1 auto;
            }
            #sby-launcher-panel .sby-lp-item {
                display: flex;
                align-items: flex-start;
                gap: 10px;
                padding: 10px;
                border-radius: 10px;
                border: 1px solid #e2e8f0;
                background: #ffffff;
                text-decoration: none;
                color: #0f172a;
                transition: transform 0.14s ease, border-color 0.14s ease, box-shadow 0.14s ease, background 0.14s ease;
            }
            #sby-launcher-panel .sby-lp-item:hover {
                background: #f8fafc;
                border-color: #94a3b8;
                transform: translateY(-1px);
                box-shadow: 0 4px 12px rgba(15, 23, 42, 0.08);
            }
            #sby-launcher-panel .sby-lp-item.active {
                background: #eff6ff;
                border-color: #2563eb;
                box-shadow: 0 0 0 1px rgba(37, 99, 235, 0.18);
            }
            #sby-launcher-panel .sby-lp-ic {
                width: 36px;
                height: 36px;
                border-radius: 10px;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                color: #ffffff;
                font-size: 16px;
                flex-shrink: 0;
                box-shadow: 0 2px 6px rgba(15, 23, 42, 0.18);
            }
            #sby-launcher-panel .sby-lp-txt {
                min-width: 0;
                display: flex;
                flex-direction: column;
                gap: 3px;
            }
            #sby-launcher-panel .sby-lp-name {
                font-size: 13px;
                font-weight: 700;
                color: #0f172a;
                line-height: 1.3;
                word-break: break-word;
            }
            #sby-launcher-panel .sby-lp-sub {
                font-size: 11.5px;
                color: #64748b;
                line-height: 1.2;
            }
            #sby-launcher-panel .sby-lp-badge-active {
                display: inline-flex;
                align-items: center;
                gap: 4px;
                width: fit-content;
                font-size: 11px;
                font-weight: 700;
                color: #1d4ed8;
                background: #dbeafe;
                padding: 1px 7px;
                border-radius: 99px;
            }
            #sby-launcher-panel .sby-lp-empty {
                display: none;
                padding: 24px 14px;
                text-align: center;
                color: #64748b;
                font-size: 13.5px;
            }
            #sby-launcher-panel .sby-lp-foot {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 10px;
                padding: 9px 14px;
                background: #f8fafc;
                border-top: 1px solid #e2e8f0;
                font-size: 12px;
                color: #64748b;
                flex-shrink: 0;
            }
            #sby-launcher-panel .sby-lp-home-link {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                color: #1d4ed8;
                font-weight: 700;
                text-decoration: none;
            }
            #sby-launcher-panel .sby-lp-home-link:hover {
                text-decoration: underline;
            }
            #sby-portal-ribbon .sby-sync-badge {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                padding: 3px 10px;
                border-radius: 99px;
                font-size: 12px;
                font-weight: 600;
                white-space: nowrap;
            }
            #sby-portal-ribbon .sby-roster-btn {
                display: inline-flex;
                align-items: center;
                gap: 5px;
                background: rgba(250,204,21,0.18);
                color: #fde047;
                border: 1px solid rgba(250,204,21,0.35);
                padding: 3px 9px;
                border-radius: 6px;
                font-size: 12px;
                font-weight: 600;
                cursor: pointer;
                white-space: nowrap;
                text-decoration: none;
                transition: all 0.15s ease;
            }
            #sby-portal-ribbon .sby-roster-btn:hover {
                background: rgba(250,204,21,0.3);
                color: #fef08a;
            }
            #sby-portal-ribbon .sby-teacher-tag {
                color: rgba(255,255,255,0.92);
                font-size: 12px;
                display: inline-flex;
                align-items: center;
                gap: 5px;
                white-space: nowrap;
            }
            /* ปุ่มกลับหน้าหลักภายในแถบเมนูด้านซ้าย (.app-sidebar) */
            #sby-sb-home-wrap {
                padding: 10px 12px 6px;
                border-bottom: 1px solid rgba(255, 255, 255, 0.14);
                flex: 0 0 auto;
            }
            #sby-sb-home-wrap .sby-sb-home-link {
                display: flex;
                align-items: center;
                gap: 10px;
                padding: 9px 12px;
                border-radius: 11px;
                background: rgba(255, 255, 255, 0.16);
                border: 1px solid rgba(255, 255, 255, 0.28);
                color: #ffffff;
                text-decoration: none;
                font-weight: 700;
                font-size: 0.9rem;
                transition: background 0.18s ease, transform 0.15s ease;
            }
            #sby-sb-home-wrap .sby-sb-home-link:hover {
                background: rgba(255, 255, 255, 0.28);
                color: #ffffff;
                transform: translateX(2px);
            }
            #sby-sb-home-wrap .sby-sb-home-link i {
                width: 20px;
                text-align: center;
            }
            @media (max-width: 1120px) {
                #sby-portal-ribbon .sby-teacher-tag { display: none; }
            }
            @media (max-width: 860px) {
                #sby-portal-ribbon .sby-home-btn span { display: none; }
                #sby-portal-ribbon .sby-roster-btn span { display: none; }
                #sby-portal-ribbon .sby-launcher-btn { max-width: 240px; }
            }
            @media (max-width: 640px) {
                #sby-launcher-panel .sby-lp-grid {
                    grid-template-columns: repeat(2, minmax(0, 1fr));
                }
                #sby-launcher-panel .sby-lp-search-wrap {
                    max-width: none;
                    flex-basis: 100%;
                }
            }
            @media (max-width: 560px) {
                #sby-portal-ribbon { padding: 0 8px; gap: 6px; }
                #sby-portal-ribbon .sby-launcher-count { display: none; }
                #sby-portal-ribbon .sby-sync-badge span { display: none; }
                #sby-portal-ribbon .sby-launcher-btn { max-width: 185px; }
            }
            @media (max-width: 420px) {
                #sby-launcher-panel .sby-lp-grid {
                    grid-template-columns: 1fr;
                }
            }
            /* ซ่อนแถบ Portal และแผงสลับโปรแกรมอัตโนมัติในโหมดฉายเต็มจอและขณะพิมพ์ */
            body.stage-on #sby-portal-ribbon,
            body.game-fs #sby-portal-ribbon,
            body.stage-full #sby-portal-ribbon,
            :fullscreen #sby-portal-ribbon,
            body.stage-on #sby-launcher-panel,
            body.game-fs #sby-launcher-panel,
            body.stage-full #sby-launcher-panel,
            :fullscreen #sby-launcher-panel {
                display: none !important;
            }
            :fullscreen body.sby-has-ribbon,
            body.stage-on,
            body.game-fs,
            body.stage-full {
                padding-top: 0 !important;
            }
            :fullscreen body.sby-has-ribbon .app-sidebar,
            :fullscreen body.sby-has-ribbon .app-topbar,
            :fullscreen body.sby-has-ribbon .sb-backdrop {
                top: 0 !important;
            }
            :fullscreen body.sby-has-ribbon .app-sidebar {
                height: 100vh !important;
            }
            @media print {
                body.sby-has-ribbon { padding-top: 0 !important; }
                #sby-portal-ribbon, #sby-launcher-panel, #sby-sb-home-wrap { display: none !important; }
            }
        `;
        document.head.appendChild(style);
        if (document.body && document.body.classList) {
            document.body.classList.add('sby-has-ribbon');
        }

        const { user } = getAuth();
        const bar = document.createElement('div');
        bar.id = 'sby-portal-ribbon';
        bar.innerHTML = `
            <div class="sby-rb-left">
                <a href="/index.html" class="sby-home-btn" title="กลับหน้าเว็บไซต์หลัก ศูนย์รวมสื่อการสอน โรงเรียนส่วนบุญโญปถัมภ์ ลำพูน">
                    <img src="/assets/img/school-logo.png" alt="สบ.">
                    <i class="fas fa-house"></i>
                    <span>หน้าหลักศูนย์สื่อฯ สบ.</span>
                </a>
                <button type="button" class="sby-launcher-btn" id="sby-launcher-btn" aria-haspopup="true" aria-expanded="false" aria-controls="sby-launcher-panel" title="คลิกเพื่อสลับไปสื่อการสอนอื่นทั้งหมด (${APPS_META.length} ระบบ)">
                    <i class="fas fa-grip sby-launcher-grip"></i>
                    <span class="sby-launcher-cur-ic" style="background:${currentApp.color}"><i class="fas ${currentApp.icon}"></i></span>
                    <span class="sby-launcher-cur-name">${currentApp.name}</span>
                    <span class="sby-launcher-count">${APPS_META.length} สื่อ</span>
                    <i class="fas fa-chevron-down sby-launcher-caret"></i>
                </button>
            </div>
            <div class="sby-rb-right">
                <button type="button" class="sby-roster-btn" id="sby-pull-roster-btn" title="ดึงรายชื่อนักเรียนและข้อมูลโรงเรียนจากฐานข้อมูลกลาง">
                    <i class="fas fa-users-gear"></i>
                    <span>ซิงค์รายชื่อนักเรียนกลาง</span>
                </button>
                <span class="sby-sync-badge" id="sby-sync-badge"></span>
                ${user ? `<span class="sby-teacher-tag"><i class="fas fa-user-check"></i><span>${user.name || user.email}</span></span>` : `<a href="/index.html" class="sby-roster-btn"><i class="fas fa-right-to-bracket"></i><span>เข้าสู่ระบบครู</span></a>`}
            </div>
        `;
        document.body.insertBefore(bar, document.body.firstChild);

        const panel = document.createElement('div');
        panel.id = 'sby-launcher-panel';
        panel.setAttribute && panel.setAttribute('role', 'menu');
        panel.setAttribute && panel.setAttribute('aria-label', 'เลือกสื่อการสอน');
        panel.innerHTML = `
            <div class="sby-lp-head">
                <div class="sby-lp-title">
                    <i class="fas fa-grip"></i>
                    <span>สลับสื่อการสอน</span>
                    <span class="sby-lp-total">${APPS_META.length} ระบบ</span>
                </div>
                <div class="sby-lp-search-wrap">
                    <i class="fas fa-magnifying-glass"></i>
                    <input type="search" id="sby-launcher-search" class="sby-lp-search" placeholder="ค้นหาสื่อการสอน..." autocomplete="off">
                </div>
            </div>
            <div class="sby-lp-grid" id="sby-launcher-grid">
                ${APPS_META.map((a) => {
                    const isActive = a.id === currentApp.id;
                    return `
                        <a href="${a.path}" class="sby-lp-item${isActive ? ' active' : ''}" data-sby-search="${(a.name + ' ' + a.short + ' ' + a.slug).toLowerCase()}" title="${a.name}" role="menuitem">
                            <span class="sby-lp-ic" style="background:${a.color}"><i class="fas ${a.icon}"></i></span>
                            <span class="sby-lp-txt">
                                <span class="sby-lp-name">${a.name}</span>
                                ${isActive
                                    ? '<span class="sby-lp-badge-active"><i class="fas fa-check"></i> กำลังใช้งาน</span>'
                                    : `<span class="sby-lp-sub">${a.short}</span>`}
                            </span>
                        </a>
                    `;
                }).join('')}
            </div>
            <div class="sby-lp-empty" id="sby-launcher-empty">ไม่พบสื่อการสอนที่ตรงกับคำค้นหา</div>
            <div class="sby-lp-foot">
                <span>โรงเรียนส่วนบุญโญปถัมภ์ ลำพูน</span>
                <a href="/index.html" class="sby-lp-home-link"><i class="fas fa-house"></i> กลับหน้าหลัก &amp; คู่มือทั้งหมด</a>
            </div>
        `;
        document.body.insertBefore(panel, bar.nextSibling || null);

        statusBadgeEl = document.getElementById('sby-sync-badge');

        // ควบคุมการเปิด/ปิดแผงสลับสื่อการสอน (App Launcher Dropdown)
        const launcherBtn = document.getElementById('sby-launcher-btn');
        const launcherSearch = document.getElementById('sby-launcher-search');
        const launcherEmpty = document.getElementById('sby-launcher-empty');

        function positionLauncherPanel() {
            if (!launcherBtn || !panel || typeof launcherBtn.getBoundingClientRect !== 'function') return;
            const rect = launcherBtn.getBoundingClientRect();
            const vw = window.innerWidth || 1024;
            const panelW = Math.min(600, vw - 24);
            const left = Math.max(12, Math.min(rect.left, vw - panelW - 12));
            panel.style.left = `${left}px`;
        }

        function setLauncherOpen(open) {
            if (!launcherBtn || !panel) return;
            const isOpen = !!open;
            if (panel.classList) panel.classList.toggle('open', isOpen);
            if (launcherBtn.classList) launcherBtn.classList.toggle('open', isOpen);
            if (launcherBtn.setAttribute) launcherBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
            if (isOpen) {
                positionLauncherPanel();
                if (launcherSearch) {
                    launcherSearch.value = '';
                    filterLauncherItems('');
                }
            }
        }

        function filterLauncherItems(query) {
            if (!panel || typeof panel.querySelectorAll !== 'function') return;
            const q = String(query || '').trim().toLowerCase();
            let visibleCount = 0;
            panel.querySelectorAll('.sby-lp-item').forEach((item) => {
                const hay = (item.getAttribute && item.getAttribute('data-sby-search')) || '';
                const matched = !q || hay.includes(q);
                item.style.display = matched ? '' : 'none';
                if (matched) visibleCount++;
            });
            if (launcherEmpty) {
                launcherEmpty.style.display = visibleCount === 0 ? 'block' : 'none';
            }
        }

        if (launcherBtn && panel) {
            launcherBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const nowOpen = !(panel.classList && panel.classList.contains('open'));
                setLauncherOpen(nowOpen);
            });
            panel.addEventListener && panel.addEventListener('click', (e) => {
                e.stopPropagation();
            });
            if (launcherSearch) {
                launcherSearch.addEventListener('input', (e) => filterLauncherItems(e.target.value));
                // ป้องกันคีย์ลัดของเกม (เช่น Buzzer / Team Quiz) ทำงานขณะพิมพ์ค้นหาชื่อโปรแกรม
                ['keydown', 'keyup', 'keypress'].forEach((ev) => {
                    launcherSearch.addEventListener(ev, (e) => {
                        if (ev === 'keydown' && e.key === 'Escape') {
                            setLauncherOpen(false);
                        }
                        e.stopPropagation();
                    });
                });
            }
            document.addEventListener('click', () => {
                if (panel.classList && panel.classList.contains('open')) setLauncherOpen(false);
            });
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape' && panel.classList && panel.classList.contains('open')) {
                    setLauncherOpen(false);
                    e.stopPropagation();
                }
            });
            if (window.addEventListener) {
                window.addEventListener('resize', () => {
                    if (panel.classList && panel.classList.contains('open')) positionLauncherPanel();
                });
            }
        }

        // แทรกเมนูลิงก์ "กลับหน้าหลักศูนย์สื่อการสอน สบ." ไว้ด้านบนของแถบเมนูด้านซ้าย (.app-sidebar)
        const sidebar = document.querySelector && document.querySelector('.app-sidebar');
        if (sidebar && !document.getElementById('sby-sb-home-wrap')) {
            const sbHome = document.createElement('div');
            sbHome.id = 'sby-sb-home-wrap';
            sbHome.innerHTML = `
                <a href="/index.html" class="sby-sb-home-link" title="กลับหน้าหลัก ศูนย์รวมสื่อการสอน โรงเรียนส่วนบุญโญปถัมภ์ ลำพูน">
                    <i class="fas fa-arrow-left"></i>
                    <span>กลับหน้าหลักศูนย์สื่อฯ สบ.</span>
                </a>
            `;
            const sbMenu = sidebar.querySelector('.sb-menu');
            if (sbMenu) sidebar.insertBefore(sbHome, sbMenu);
            else sidebar.appendChild(sbHome);
        }

        const pullBtn = document.getElementById('sby-pull-roster-btn');
        if (pullBtn) {
            pullBtn.addEventListener('click', () => manualPullMasterRoster(currentApp));
        }
    }

    /* =====================================================================
       ระบบดึงและบันทึกข้อมูลกับ Cloudflare Pages Functions API
       ===================================================================== */
    let isPulling = false;
    let syncTimer = null;

    async function pushAppDataToCloud(currentApp) {
        if (isPulling || !window.Store || !Store.data) return;
        const { token, user } = getAuth();
        if (!token || !user) {
            setSyncState('local', 'โหมดออฟไลน์ (ไม่ได้ล็อกอิน)');
            return;
        }

        setSyncState('syncing', 'กำลังบันทึกออนไลน์...');
        try {
            const res = await fetch('/api/app-data', {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`,
                },
                body: JSON.stringify({
                    appId: currentApp.id,
                    data: Store.data,
                    syncMasterRoster: false,
                }),
            });
            if (res.ok) {
                const timeStr = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
                setSyncState('synced', `ซิงค์ออนไลน์แล้ว ${timeStr} น.`);
            } else {
                setSyncState('error', 'บันทึกคลาวด์ไม่สำเร็จ');
            }
        } catch (err) {
            setSyncState('local', 'ออฟไลน์ (บันทึกในเครื่องแล้ว)');
        }
    }

    function scheduleCloudPush(currentApp) {
        if (isPulling) return;
        clearTimeout(syncTimer);
        syncTimer = setTimeout(() => pushAppDataToCloud(currentApp), 1200);
    }

    function dismissWelcomeModalIfOpen() {
        if (window.Store && typeof Store.setMeta === 'function') {
            Store.setMeta({ dismissedWelcome: true });
        }
        try {
            if (window.Swal && typeof Swal.isVisible === 'function' && Swal.isVisible()) {
                const popup = typeof Swal.getPopup === 'function' ? Swal.getPopup() : null;
                const text = popup ? (popup.textContent || '') : '';
                if (text.includes('ยินดีต้อนรับ') && text.includes('ทดลองด้วยข้อมูลตัวอย่าง')) {
                    // ป้องกัน else branch ของ welcome() พาเปลี่ยนหน้าจากหน้าแรกเมื่อปิด Modal อัตโนมัติหลังซิงค์ข้อมูลจาก Cloud
                    const origGo = window.App && typeof App.go === 'function' ? App.go : null;
                    if (origGo) {
                        let restored = false;
                        const restore = () => {
                            if (restored) return;
                            restored = true;
                            if (window.App && App.go === guardedGo) App.go = origGo;
                        };
                        const guardedGo = function () {
                            restore();
                            if (window.App && typeof App.render === 'function') App.render();
                        };
                        App.go = guardedGo;
                        setTimeout(restore, 0);
                    }
                    Swal.close();
                }
            }
        } catch (e) { /* ignore */ }
    }

    function refreshAppView(d) {
        if (!window.Store) return;
        if (typeof Store.replaceAll === 'function') {
            Store.replaceAll(d, 'cloud-sync');
        } else if (typeof Store.replace === 'function') {
            Store.replace(d);
        }
        if (window.App && typeof App.refreshChrome === 'function') App.refreshChrome();
        if (window.App && typeof App.render === 'function') App.render();
    }

    async function manualPullMasterRoster(currentApp) {
        const { token } = getAuth();
        let roster = getMasterRosterLocal();

        if (token) {
            setSyncState('syncing', 'กำลังดึงรายชื่อกลาง...');
            try {
                const res = await fetch('/api/roster', {
                    headers: { 'Authorization': `Bearer ${token}` },
                });
                if (res.ok) {
                    const json = await res.json();
                    if (json.ok) {
                        roster = { schoolProfile: json.schoolProfile, classes: json.classes };
                        saveMasterRosterLocal(roster);
                    }
                }
            } catch (e) { /* fallback to local master roster */ }
        }

        if (!roster || (!roster.classes?.length && !roster.schoolProfile?.name)) {
            if (window.U && U.toast) {
                U.toast('ยังไม่มีรายชื่อนักเรียนในฐานข้อมูลกลาง คุณครูสามารถเพิ่มได้ที่หน้าเว็บไซต์หลัก หรือนำเข้าจาก Excel ในหน้านี้ได้เลย', { type: 'warn', ms: 5000 });
            }
            setSyncState(token ? 'synced' : 'local');
            return;
        }

        isPulling = true;
        try {
            const copy = JSON.parse(JSON.stringify(Store.data));
            // บังคับอัปเดตรายชื่อนักเรียนและข้อมูลโรงเรียนจากส่วนกลาง
            if (copy.school && roster.schoolProfile) {
                Object.assign(copy.school, {
                    name: roster.schoolProfile.name || copy.school.name,
                    agency: roster.schoolProfile.agency || copy.school.agency,
                    academicYear: roster.schoolProfile.academicYear || copy.school.academicYear,
                    semester: roster.schoolProfile.semester || copy.school.semester,
                    director: roster.schoolProfile.director || copy.school.director,
                    teacherName: roster.schoolProfile.teacherName || copy.school.teacherName,
                    teacherPosition: roster.schoolProfile.teacherPosition || copy.school.teacherPosition,
                });
            }
            applyMasterRosterToApp(currentApp.id, copy, roster);
            refreshAppView(copy);
            if (window.Store && typeof Store.isEmpty === 'function' && !Store.isEmpty()) {
                dismissWelcomeModalIfOpen();
            }
            if (window.U && U.toast) {
                U.toast(`ซิงค์ข้อมูลโรงเรียนและรายชื่อนักเรียนส่วนกลาง (${(roster.classes || []).length} ห้องเรียน) เรียบร้อยแล้ว`, { type: 'ok', ms: 4000 });
            }
        } finally {
            isPulling = false;
            scheduleCloudPush(currentApp);
        }
    }

    async function bootSync(currentApp) {
        const { token, user } = getAuth();
        const localRoster = getMasterRosterLocal();
        const initialLocalUpdated = window.Store && Store.data && Store.data.updatedAt
            ? new Date(Store.data.updatedAt).getTime() || 0
            : 0;
        const initialLocalEmpty = window.Store && typeof Store.isEmpty === 'function' ? Store.isEmpty() : false;

        // 1. หากมี Master Roster ในเครื่อง ให้ซิงค์ข้อมูลโรงเรียนและห้องเรียนตั้งต้นทันที
        if (localRoster && window.Store && Store.data) {
            isPulling = true;
            try {
                const copy = JSON.parse(JSON.stringify(Store.data));
                if (applyMasterRosterToApp(currentApp.id, copy, localRoster)) {
                    refreshAppView(copy);
                    if (typeof Store.isEmpty === 'function' && !Store.isEmpty()) {
                        dismissWelcomeModalIfOpen();
                    }
                }
            } finally {
                isPulling = false;
            }
        }

        if (!token || !user) {
            setSyncState('local', 'บันทึกในเครื่อง (ยังไม่ได้ล็อกอิน)');
            return;
        }

        setSyncState('syncing', 'กำลังโหลดข้อมูลออนไลน์...');
        try {
            const [appRes, rosterRes] = await Promise.all([
                fetch(`/api/app-data?appId=${encodeURIComponent(currentApp.id)}`, {
                    headers: { 'Authorization': `Bearer ${token}` },
                }),
                fetch('/api/roster', {
                    headers: { 'Authorization': `Bearer ${token}` },
                }),
            ]);

            let roster = localRoster;
            if (rosterRes.ok) {
                const rJson = await rosterRes.json();
                if (rJson.ok) {
                    roster = { schoolProfile: rJson.schoolProfile, classes: rJson.classes };
                    saveMasterRosterLocal(roster);
                }
            }

            if (appRes.ok) {
                const aJson = await appRes.json();
                let shouldPush = false;
                let hydratedFromCloud = false;
                isPulling = true;
                try {
                    if (aJson.ok && aJson.data) {
                        hydratedFromCloud = true;
                        const cloudData = aJson.data;
                        const cloudTsStr = cloudData.updatedAt || aJson.updatedAt || '';
                        const cloudUpdated = cloudTsStr ? new Date(cloudTsStr).getTime() || 0 : 0;

                        if (initialLocalEmpty || !initialLocalUpdated || cloudUpdated >= initialLocalUpdated) {
                            if (!cloudData.updatedAt && aJson.updatedAt) {
                                cloudData.updatedAt = aJson.updatedAt;
                            }
                            if (roster && applyMasterRosterToApp(currentApp.id, cloudData, roster)) {
                                shouldPush = true;
                            }
                            refreshAppView(cloudData);
                        } else {
                            shouldPush = true;
                            if (roster) {
                                const copy = JSON.parse(JSON.stringify(Store.data));
                                if (applyMasterRosterToApp(currentApp.id, copy, roster)) {
                                    refreshAppView(copy);
                                }
                            }
                        }
                    } else {
                        shouldPush = true;
                        if (roster) {
                            const copy = JSON.parse(JSON.stringify(Store.data));
                            if (applyMasterRosterToApp(currentApp.id, copy, roster)) {
                                refreshAppView(copy);
                            }
                        }
                    }
                } finally {
                    isPulling = false;
                }
                if (hydratedFromCloud || (window.Store && typeof Store.isEmpty === 'function' && !Store.isEmpty())) {
                    dismissWelcomeModalIfOpen();
                }
                setSyncState('synced', 'ซิงค์ออนไลน์พร้อมใช้งาน');
                // หากบน Cloud ยังไม่มีข้อมูลของแอปนี้ หรือ Master Roster มีการปรับรายการห้อง/รหัสนักเรียน ให้ซิงค์ app_states ขึ้น Cloud
                if (shouldPush) {
                    scheduleCloudPush(currentApp);
                }
            } else {
                setSyncState('local', 'ใช้ข้อมูลในเครื่อง');
            }
        } catch (err) {
            setSyncState('local', 'โหมดออฟไลน์ (บันทึกในเครื่อง)');
        }
    }

    function init() {
        const currentApp = detectCurrentApp();
        injectPortalRibbon(currentApp);

        if (window.Store && typeof Store.on === 'function') {
            Store.on(() => {
                scheduleCloudPush(currentApp);
            });
        }
        bootSync(currentApp);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        setTimeout(init, 50);
    }
})();
