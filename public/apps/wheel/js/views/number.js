/* =====================================================================
   สุ่มตัวเลข: ช่วงตัวเลข จำนวนที่ต้องการ ไม่ซ้ำกับที่ออกไปแล้ว
   รองรับ 2 รูปแบบการแสดงผล: ลูกบอลตัวเลข (สล็อต) และ วงล้อสุ่มตัวเลข (Wheel)
   จับคู่เลขที่กับรายชื่อในห้องได้ (เช่น สุ่มเลขที่ 1–35 แล้วแสดงชื่อ)
   ===================================================================== */
(function () {
    'use strict';

    const MAX_WHEEL_SLICES = 200;
    const SAMPLE_WHEEL_SLICES = 60;

    let root = null;
    let rolling = false;
    let timers = [];
    let keyHandler = null;
    let matchList = true;
    let numWheel = null;
    let wheelSig = '';

    const S = () => Store.data.numberSession;
    const L = () => Store.currentList();
    const st = () => Store.data.settings;
    const isWheelMode = () => S().display === 'wheel';

    function render(el) {
        root = el;
        destroyWheel();
        if (keyHandler) document.removeEventListener('keydown', keyHandler);
        el.innerHTML = `
            ${U.hero({ cls: 'hero--number', icon: 'fa-dice', title: 'สุ่มตัวเลข', sub: 'สุ่มเลขที่ เลขข้อสอบ เลขรางวัล ฯลฯ เลือกแสดงเป็นลูกบอลหรือวงล้อหมุนได้ ไม่ซ้ำกับที่ออกไปแล้ว และแสดงชื่อนักเรียนตามเลขที่ได้' })}
            <div class="number-layout">
                <div class="panel panel--theme">
                    <div class="panel-head"><span class="ic-box sm" style="--a:var(--ac);--b:var(--ac-2)"><i class="fas fa-sliders"></i></span><div><h3>ตั้งค่า</h3><small id="nm-info"></small></div></div>
                    <div class="panel-body" id="nm-form"></div>
                </div>
                <section class="stage-area number-stage" id="nm-stage">
                    <div class="stage-top">
                        <div class="stage-title"><span class="stage-ic" id="nm-stage-ic"><i class="fas fa-dice"></i></span><div><b id="nm-stage-title">สุ่มตัวเลข</b><small id="nm-sub"></small></div></div>
                        <div class="stage-tools">
                            <button type="button" class="btn-x ghost sm on-dark" id="nm-sound" title="เปิด/ปิดเสียง"></button>
                            ${App.stageButton('on-dark')}
                        </div>
                    </div>
                    <div class="num-show" id="nm-show"></div>
                    <div class="num-go" id="nm-go-wrap"><button type="button" class="btn-x on-white lg" id="nm-go"><i class="fas fa-dice"></i>สุ่มตัวเลข</button></div>
                    <div class="num-drawn" id="nm-drawn"></div>
                </section>
            </div>`;
        App.bindStage(el, el.querySelector('#nm-stage'));
        el.querySelector('#nm-go').onclick = draw;
        el.querySelector('#nm-sound').onclick = () => document.getElementById('tb-sound').click();
        keyHandler = (e) => {
            if (App.current !== 'number' || e.repeat) return;
            if (e.target && e.target.closest('input, textarea, select, [contenteditable], .swal2-container')) return;
            if (App.winOpen() || document.querySelector('.swal2-container')) return;
            if (e.key === ' ' || e.key === 'Enter') {
                if (e.target && e.target.closest('button, a') && e.target.id !== 'nm-go' && e.target.id !== 'nm-wheel-spin') return;
                e.preventDefault();
                draw();
            } else if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey) {
                e.preventDefault();
                Stage.toggle(root.querySelector('#nm-stage'));
            }
        };
        document.addEventListener('keydown', keyHandler);
        renderForm();
        renderShow(lastNumbers(), false);
        renderDrawn();
    }

    function destroyWheel() {
        if (numWheel) {
            numWheel.destroy();
            numWheel = null;
        }
        wheelSig = '';
    }

    function lastNumbers() {
        const h = Store.data.history.find((x) => x.mode === 'number');
        return h ? h.data.numbers : [];
    }

    function nameOf(n) {
        const l = L();
        if (!matchList || !l || l.kind === 'custom') return '';
        const s = l.items.find((x) => x.no === n);
        return s ? `${s.firstName}${s.lastName ? ` ${s.lastName}` : ''}` : '';
    }

    function poolInfo() {
        const s = S();
        const lo = Math.min(s.min, s.max);
        const hi = Math.max(s.min, s.max);
        const span = hi - lo + 1;
        const drawnSet = s.unique ? new Set(s.drawn.filter((v) => v >= lo && v <= hi)) : new Set();
        const left = s.unique ? Math.max(0, span - drawnSet.size) : span;
        return { lo, hi, span, drawnSet, left };
    }

    /** สร้างรายการตัวเลขที่จะแสดงบนวงล้อ (รองรับช่วงใหญ่โดยจำกัดจำนวนช่องเพื่อความลื่นไหล 60fps) */
    function buildWheelItems(mustInclude) {
        const { lo, hi, span, drawnSet, left } = poolInfo();
        if (left === 0) return { items: [], sampled: false };

        if (span <= MAX_WHEEL_SLICES) {
            const items = [];
            for (let v = lo; v <= hi; v += 1) {
                if (!drawnSet.has(v)) items.push({ id: `n_${v}`, num: v, weight: 1 });
            }
            return { items, sampled: false };
        }

        const picked = new Set();
        if (mustInclude != null && mustInclude >= lo && mustInclude <= hi && !drawnSet.has(mustInclude)) {
            picked.add(mustInclude);
        }
        const target = Math.min(SAMPLE_WHEEL_SLICES, left);
        let guard = 0;
        while (picked.size < target && guard < target * 20) {
            const v = RNG.range(lo, hi);
            if (!drawnSet.has(v)) picked.add(v);
            guard += 1;
        }
        const arr = [...picked].sort((a, b) => a - b);
        return {
            items: arr.map((v) => ({ id: `n_${v}`, num: v, weight: 1 })),
            sampled: left > target,
        };
    }

    function updateStageHeader() {
        if (!root) return;
        const s = S();
        const wheelMode = isWheelMode();
        const { lo, hi, span, left } = poolInfo();
        root.querySelector('#nm-stage-ic').innerHTML = `<i class="fas ${wheelMode ? 'fa-dharmachakra' : 'fa-dice'}"></i>`;
        root.querySelector('#nm-stage-title').textContent = wheelMode ? 'วงล้อสุ่มตัวเลข' : 'สุ่มตัวเลข';
        root.querySelector('#nm-info').textContent = `${span.toLocaleString()} ตัวเลข${s.unique ? ` • เหลือ ${left.toLocaleString()} ตัว` : ''}`;
        root.querySelector('#nm-sub').textContent = `ช่วง ${lo.toLocaleString()}–${hi.toLocaleString()} • ครั้งละ ${s.count} ตัว${s.unique ? ` • เหลือ ${left.toLocaleString()} ตัว` : ''}`;
        root.querySelector('#nm-sound').innerHTML = `<i class="fas ${st().sound ? 'fa-volume-high' : 'fa-volume-xmark'}"></i><span class="d-none d-xxl-inline">${st().sound ? 'เสียงเปิด' : 'เสียงปิด'}</span>`;
        const goWrap = root.querySelector('#nm-go-wrap');
        if (goWrap) goWrap.hidden = wheelMode;
    }

    function renderForm() {
        const s = S();
        const l = L();
        const wheelMode = isWheelMode();
        const box = root.querySelector('#nm-form');
        const classMax = l && l.kind === 'class' ? Math.max(0, ...l.items.map((x) => (x.no === '' ? 0 : x.no))) : 0;
        box.innerHTML = `
            <div class="mb-3">
                <label class="form-label">รูปแบบการแสดงผล</label>
                <div class="seg full" role="tablist" aria-label="รูปแบบการแสดงผล">
                    <button type="button" role="tab" data-disp="ball" class="${!wheelMode ? 'active' : ''}"${rolling ? ' disabled' : ''}><i class="fas fa-dice me-1"></i>ลูกบอลตัวเลข</button>
                    <button type="button" role="tab" data-disp="wheel" class="${wheelMode ? 'active' : ''}"${rolling ? ' disabled' : ''}><i class="fas fa-dharmachakra me-1"></i>วงล้อหมุน</button>
                </div>
            </div>
            <div class="row g-2">
                <div class="col-6"><label class="form-label" for="nm-min">ตั้งแต่</label><input class="form-control form-control-lg" id="nm-min" type="number" inputmode="numeric" value="${s.min}"${rolling ? ' disabled' : ''}></div>
                <div class="col-6"><label class="form-label" for="nm-max">ถึง</label><input class="form-control form-control-lg" id="nm-max" type="number" inputmode="numeric" value="${s.max}"${rolling ? ' disabled' : ''}></div>
                <div class="col-12"><label class="form-label" for="nm-count">จำนวนตัวเลขต่อครั้ง</label>
                    <div class="num-step"><button type="button" data-d="-1" aria-label="ลด"${rolling ? ' disabled' : ''}><i class="fas fa-minus"></i></button><input class="form-control" id="nm-count" type="number" min="1" max="50" inputmode="numeric" value="${s.count}"${rolling ? ' disabled' : ''}><button type="button" data-d="1" aria-label="เพิ่ม"${rolling ? ' disabled' : ''}><i class="fas fa-plus"></i></button></div></div>
            </div>
            <div class="preset-row">
                <span>ช่วงด่วน:</span>
                ${classMax ? `<button type="button" class="chip-btn" data-p="1-${classMax}"${rolling ? ' disabled' : ''}>เลขที่ ${U.esc(l.name)} (1–${classMax})</button>` : ''}
                <button type="button" class="chip-btn" data-p="1-6"${rolling ? ' disabled' : ''}>ลูกเต๋า 1–6</button>
                <button type="button" class="chip-btn" data-p="1-10"${rolling ? ' disabled' : ''}>1–10</button>
                <button type="button" class="chip-btn" data-p="1-100"${rolling ? ' disabled' : ''}>1–100</button>
            </div>
            ${wheelMode ? `
                <div class="mt-3">
                    <label class="form-label" for="nm-dur">เวลาหมุนวงล้อ <b id="nm-dur-v">${st().duration}</b> วินาที</label>
                    <input type="range" class="form-range" id="nm-dur" min="3" max="15" step="1" value="${st().duration}"${rolling ? ' disabled' : ''}>
                </div>
            ` : ''}
            <label class="opt-switch mt-2"><input type="checkbox" id="nm-unique"${s.unique ? ' checked' : ''}${rolling ? ' disabled' : ''}><div><b>ไม่ซ้ำกับตัวที่ออกแล้ว</b><small>ตัวเลขที่ออกไปแล้วจะไม่ออกซ้ำ จนกว่าจะกด "ล้างตัวเลขที่ออกแล้ว"</small></div></label>
            ${l && l.kind === 'class' ? `<label class="opt-switch"><input type="checkbox" id="nm-match"${matchList ? ' checked' : ''}><div><b>แสดงชื่อตามเลขที่</b><small>จับคู่ตัวเลขกับเลขที่ใน ${U.esc(`ห้อง ${l.name}`)} <a href="#/lists" class="ms-1">เปลี่ยนห้อง</a></small></div></label>` : ''}`;

        box.querySelectorAll('[data-disp]').forEach((b) => {
            b.onclick = () => {
                if (rolling) return;
                const next = b.dataset.disp === 'wheel' ? 'wheel' : 'ball';
                if (s.display === next) return;
                s.display = next;
                if (next !== 'wheel') destroyWheel();
                Store.commit('number');
                renderForm();
                renderShow(lastNumbers(), false);
            };
        });

        const save = () => {
            const mn = U.toInt(box.querySelector('#nm-min').value, 1);
            const mx = U.toInt(box.querySelector('#nm-max').value, mn);
            const prev = `${s.min}-${s.max}`;
            s.min = mn; s.max = mx;
            s.count = Math.max(1, Math.min(50, U.toInt(box.querySelector('#nm-count').value, 1)));
            if (prev !== `${s.min}-${s.max}`) s.drawn = [];
            Store.commit('number');
        };
        box.querySelector('#nm-min').onchange = save;
        box.querySelector('#nm-max').onchange = save;
        box.querySelector('#nm-count').onchange = save;
        box.querySelectorAll('[data-d]').forEach((b) => { b.onclick = () => { const i = box.querySelector('#nm-count'); i.value = Math.max(1, Math.min(50, U.toInt(i.value, 1) + +b.dataset.d)); save(); }; });
        box.querySelectorAll('[data-p]').forEach((b) => {
            b.onclick = () => { const [a, c] = b.dataset.p.split('-').map(Number); s.min = a; s.max = c; s.drawn = []; Store.commit('number'); };
        });
        const dur = box.querySelector('#nm-dur');
        if (dur) {
            dur.oninput = () => { box.querySelector('#nm-dur-v').textContent = dur.value; };
            dur.onchange = () => { st().duration = +dur.value; Store.commit('settings'); };
        }
        box.querySelector('#nm-unique').onchange = (e) => { s.unique = e.target.checked; Store.commit('number'); };
        const m = box.querySelector('#nm-match');
        if (m) m.onchange = (e) => { matchList = e.target.checked; renderShow(lastNumbers(), false); };
        updateStageHeader();
    }

    function renderWheelShow(nums) {
        const box = root.querySelector('#nm-show');
        const { lo, hi, span, left } = poolInfo();
        const s = st();

        if (!numWheel || !box.querySelector('#nm-wheel-host')) {
            destroyWheel();
            box.innerHTML = `
                <div class="num-wheel-wrap">
                    <div class="wheel-host num-wheel-host" id="nm-wheel-host">
                        <button type="button" class="wheel-hub" id="nm-wheel-spin" aria-label="หมุนวงล้อตัวเลข"><span>หมุน!</span></button>
                    </div>
                    <div class="num-wheel-res" id="nm-wheel-res"></div>
                    <div class="num-wheel-note" id="nm-wheel-note"></div>
                </div>`;
            numWheel = new Wheel(box.querySelector('#nm-wheel-host'), { onTick: (k) => Sound.tick(k) });
            box.querySelector('#nm-wheel-spin').onclick = draw;
        }

        const nsig = [lo, hi, S().unique, left, S().drawn.join(','), s.palette].join('|');
        if (nsig !== wheelSig) {
            wheelSig = nsig;
            const built = buildWheelItems(null);
            numWheel.setItems(built.items, {
                useWeight: false,
                labelFn: (it) => String(it.num),
                palette: Store.PALETTES[s.palette],
            });
            const noteEl = box.querySelector('#nm-wheel-note');
            if (noteEl) {
                if (left === 0) {
                    noteEl.textContent = 'สุ่มครบทุกตัวเลขแล้ว — กด "เริ่มใหม่" กลางวงล้อเพื่อล้างและเริ่มรอบใหม่';
                } else if (built.sampled) {
                    noteEl.textContent = `ช่วงตัวเลขกว้าง (${span.toLocaleString()} ตัว) — แสดงตัวอย่าง ${built.items.length} ช่องบนวงล้อ โดยระบบสุ่มจากทุกตัวเลขจริงในช่วง ${lo.toLocaleString()}–${hi.toLocaleString()}`;
                } else {
                    noteEl.textContent = 'กดปุ่ม "หมุน!" กลางวงล้อ หรือกด Space / Enter';
                }
            }
        }

        const hub = box.querySelector('#nm-wheel-spin');
        if (hub) {
            hub.disabled = rolling;
            hub.innerHTML = `<span>${rolling ? '<i class="fas fa-circle-notch fa-spin"></i>' : (left === 0 ? 'เริ่มใหม่' : 'หมุน!')}</span>`;
            hub.classList.toggle('is-new', left === 0 && !rolling);
        }

        const resEl = box.querySelector('#nm-wheel-res');
        if (resEl) {
            if (rolling) {
                resEl.innerHTML = '<span>กำลังหมุนวงล้อ...</span>';
            } else if (nums && nums.length) {
                resEl.innerHTML = nums.map((n) => {
                    const nm = nameOf(n);
                    return `<span class="nwr-pill"><i class="fas fa-star" style="color:#f59e0b"></i>${n.toLocaleString()}${nm ? ` <small>${U.esc(nm)}</small>` : ''}</span>`;
                }).join('');
            } else {
                resEl.innerHTML = '';
            }
        }
    }

    function renderShow(nums, rollingNow) {
        updateStageHeader();
        if (isWheelMode()) {
            renderWheelShow(nums);
            return;
        }
        destroyWheel();
        const box = root.querySelector('#nm-show');
        if (!nums.length) {
            box.innerHTML = '<div class="num-ball big is-empty"><span>?</span></div><div class="num-name">กดปุ่ม "สุ่มตัวเลข" หรือ Space</div>';
            return;
        }
        if (nums.length === 1) {
            const nm = rollingNow ? '' : nameOf(nums[0]);
            box.innerHTML = `<div class="num-ball big${rollingNow ? ' is-rolling' : ' is-final'}"><span>${nums[0].toLocaleString()}</span></div><div class="num-name">${nm ? U.esc(nm) : '&nbsp;'}</div>`;
            return;
        }
        box.innerHTML = `<div class="num-balls">${nums.map((n) => `<div class="num-ball${rollingNow ? ' is-rolling' : ' is-final'}"><span>${n.toLocaleString()}</span>${!rollingNow && nameOf(n) ? `<small>${U.esc(nameOf(n))}</small>` : ''}</div>`).join('')}</div>`;
    }

    function renderDrawn() {
        const s = S();
        const box = root.querySelector('#nm-drawn');
        box.innerHTML = s.drawn.length ? `
            <div class="nd-head"><span><i class="fas fa-clock-rotate-left"></i>ออกแล้ว ${s.drawn.length} ตัว (เรียงตามลำดับที่ออก)</span><button type="button" class="btn-x on-dark sm" id="nm-reset"${rolling ? ' disabled' : ''}><i class="fas fa-eraser"></i>ล้างตัวเลขที่ออกแล้ว</button></div>
            <div class="nd-list">${s.drawn.slice(-60).map((v) => `<span>${v.toLocaleString()}</span>`).join('')}${s.drawn.length > 60 ? '<em>…</em>' : ''}</div>` : '';
        const r = box.querySelector('#nm-reset');
        if (r) r.onclick = async () => {
            if (!(await U.confirm('ล้างตัวเลขที่ออกแล้ว?', 'ตัวเลขทุกตัวจะกลับมาสุ่มได้อีกครั้ง (ประวัติการสุ่มยังอยู่)', { confirmText: 'ล้าง', icon: 'question' }))) return;
            S().drawn = [];
            Store.commit('number');
        };
    }

    function recordResult(lo, hi, final) {
        const s = S();
        s.drawn = s.drawn.concat(final).slice(-5000);
        const l = L();
        const names = final.map((n) => nameOf(n));
        Store.addHistory('number', matchList && l && l.kind === 'class' ? l : null, 'สุ่มตัวเลข', {
            min: lo,
            max: hi,
            count: final.length,
            unique: s.unique,
            display: s.display,
            numbers: final,
            names: names.some(Boolean) ? names : undefined,
        });
    }

    function drawWheel(res) {
        const s = S();
        const { lo, hi, span } = poolInfo();
        const final = res.numbers;
        const winNum = final[0];

        if (!numWheel) renderWheelShow(lastNumbers());
        // ถ้าช่วงตัวเลขใหญ่กว่า MAX_WHEEL_SLICES ให้สร้างวงล้อที่รับประกันว่ามี winNum อยู่บนวงล้อ
        let winnerIdx = numWheel.items.findIndex((it) => it.num === winNum);
        if (winnerIdx < 0 || span > MAX_WHEEL_SLICES) {
            const built = buildWheelItems(winNum);
            numWheel.setItems(built.items, {
                useWeight: false,
                labelFn: (it) => String(it.num),
                palette: Store.PALETTES[st().palette],
            });
            winnerIdx = numWheel.items.findIndex((it) => it.num === winNum);
        }
        if (winnerIdx < 0) return;

        Sound.unlock();
        Sound.start();
        rolling = true;
        root.querySelector('#nm-stage').classList.add('is-spinning');
        renderForm();
        renderWheelShow([]);
        renderDrawn();

        const plan = numWheel.spin({
            duration: st().duration,
            winner: winnerIdx,
            onDone: () => {
                rolling = false;
                if (!root || App.current !== 'number') return;
                root.querySelector('#nm-stage').classList.remove('is-spinning');
                recordResult(lo, hi, final);
                const winColor = numWheel && numWheel.colors[numWheel.winIndex] ? numWheel.colors[numWheel.winIndex] : null;
                renderForm();
                renderWheelShow(final);
                renderDrawn();

                const { left } = poolInfo();
                const l = L();
                const singleName = final.length === 1 ? nameOf(winNum) : '';
                const multiSub = final.length > 1
                    ? final.map((n) => {
                        const nm = nameOf(n);
                        return nm ? `<b>${n.toLocaleString()}</b> (${U.esc(nm)})` : `<b>${n.toLocaleString()}</b>`;
                    }).join(' • ')
                    : (singleName ? `เลขที่ <b>${winNum.toLocaleString()}</b> • ห้อง ${U.esc(l.name)}` : `ช่วง ${lo.toLocaleString()}–${hi.toLocaleString()}`);

                App.showWin({
                    kicker: final.length === 1 ? 'ตัวเลขที่สุ่มได้คือ' : `สุ่มได้ ${final.length} ตัวเลข`,
                    icon: 'fa-dharmachakra',
                    badge: final.length === 1 ? String(winNum) : '',
                    title: final.length === 1 ? (singleName || winNum.toLocaleString()) : final.map((n) => n.toLocaleString()).join(', '),
                    sub: multiSub,
                    note: s.unique
                        ? (left === 0 ? 'ครบทุกตัวเลขแล้ว — กดหมุนอีกครั้งเพื่อล้างและเริ่มรอบใหม่' : `นำออกจากวงล้อแล้ว (ไม่ซ้ำ) • เหลือ ${left.toLocaleString()} ตัว`)
                        : '',
                    color: winColor,
                    actions: [
                        { label: left === 0 && s.unique ? 'เริ่มรอบใหม่' : 'หมุนอีกครั้ง', icon: 'fa-play', cls: 'primary', onClick: () => setTimeout(draw, 320) },
                    ],
                });
            },
        });
        if (!plan) {
            rolling = false;
            root.querySelector('#nm-stage').classList.remove('is-spinning');
            renderForm();
        }
    }

    function draw() {
        if (rolling || App.winOpen()) return;
        const s = S();
        const { left } = poolInfo();

        // ในโหมดวงล้อ ถ้าตัวเลขไม่ซ้ำถูกสุ่มจนหมดแล้ว กด "เริ่มใหม่" ให้ล้างและเริ่มสุ่มใหม่เหมือนวงล้อสุ่มชื่อ
        if (isWheelMode() && s.unique && left === 0) {
            s.drawn = [];
            Store.commit('number');
            U.toast('เริ่มรอบใหม่แล้ว — ตัวเลขทุกตัวกลับเข้าวงล้อ', { type: 'ok', icon: 'fa-rotate', ms: 3000 });
            setTimeout(draw, 550);
            return;
        }

        const res = Engine.drawNumbers(s.min, s.max, s.count, s.unique, s.drawn);
        if (!res.ok) {
            U.alert('สุ่มไม่ได้', `${U.esc(res.error)}${s.unique ? '<br><small>กด "ล้างตัวเลขที่ออกแล้ว" เพื่อเริ่มใหม่ หรือปิด "ไม่ซ้ำ"</small>' : ''}`, 'info');
            return;
        }

        if (isWheelMode()) {
            drawWheel(res);
            return;
        }

        Sound.unlock();
        rolling = true;
        const btn = root.querySelector('#nm-go');
        btn.disabled = true;
        const lo = Math.min(s.min, s.max);
        const hi = Math.max(s.min, s.max);
        const final = res.numbers;
        const steps = 22;
        let k = 0;
        const tick = () => {
            if (!root) return;
            if (k < steps) {
                renderShow(final.map(() => RNG.range(lo, hi)), true);
                Sound.roll();
                k += 1;
                timers.push(setTimeout(tick, 30 + k * k * 0.35)); // ค่อย ๆ ช้าลง (รวมราว 2 วินาที)
                return;
            }
            rolling = false;
            btn.disabled = false;
            recordResult(lo, hi, final);
            renderShow(final, false);
            renderForm();
            renderDrawn();
            Sound.win();
            FX.confetti({ count: final.length === 1 ? 140 : 90, y: 0.35 });
        };
        tick();
    }

    function refresh(reason) {
        if (!root || rolling) return;
        if (reason === 'history') return;
        renderForm();
        renderDrawn();
        renderShow(lastNumbers(), false);
    }
    function leave() {
        timers.forEach(clearTimeout);
        timers = [];
        destroyWheel();
        rolling = false;
        if (keyHandler) document.removeEventListener('keydown', keyHandler);
        keyHandler = null;
        root = null;
    }

    window.Views = window.Views || {};
    window.Views.number = { render, refresh, leave };
})();
