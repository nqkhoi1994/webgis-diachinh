// NÂNG CẤP WebGIS: nạp sau đoạn mã chính của index.html (và cần chạy nang_cap.sql trên Supabase)
(function () {
    'use strict';

    const KHO_PDF = 'ho-so-pdf', KHO_MAU = 'mau-in', KHO_ANH = 'anh-hien-truong';
    const TEN_TT = { '1': 'Nhập mới', '2': 'Đang đo vẽ', '3': 'Xin số ký', '4': 'Đã có bản vẽ' };
    const toi = () => window.currentUserProfile || {};
    const la = (...vt) => vt.includes(toi().role);

    // ---------- Tiện ích ----------
    const thayDau = { '<': '‹', '>': '›', '"': '”', "'": '’', '`': '’' };
    function lamSach(v) {
        if (typeof v === 'string') return v.replace(/[<>"'`]/g, c => thayDau[c]);
        if (Array.isArray(v)) return v.map(lamSach);
        if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, lamSach(x)]));
        return v;
    }
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const tien = n => Math.round(Number(n) || 0).toLocaleString('vi-VN') + ' đ';
    const soTien = s => Number(String(s || '').replace(/\D/g, '')) || 0;
    const homNay = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
    const ngayVN = s => s ? String(s).slice(0, 10).split('-').reverse().join('/') : '-';
    const gioVN = s => s ? new Date(s).toLocaleString('vi-VN', { hour12: false }) : '-';
    const tenAnToan = s => String(s).replace(/[^a-zA-Z0-9._-]/g, '_');
    const timHs = id => danhSachHoSoData.find(h => h.id === id);

    // Tạo phần tử: chữ luôn được gán dạng văn bản nên không chèn mã được
    function h(the, thuocTinh, ...con) {
        const e = document.createElement(the);
        Object.entries(thuocTinh || {}).forEach(([k, v]) => {
            if (v === null || v === undefined || v === false) return;
            if (k.startsWith('on')) e[k] = v; else if (k === 'class') e.className = v; else e.setAttribute(k, v === true ? '' : v);
        });
        con.flat().forEach(c => { if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : String(c)); });
        return e;
    }
    const nut = (nhan, xuLy, lop = '') => h('button', { type: 'button', class: 'nc-nut ' + lop, onclick: xuLy }, nhan);
    const bang = (cot, dong) => h('div', { class: 'nc-cuon' }, h('table', { class: 'nc-bang' },
        h('thead', {}, h('tr', {}, cot.map(c => h('th', {}, c)))),
        h('tbody', {}, dong.length ? dong.map(d => h('tr', {}, d.map(o => h('td', {}, o))))
            : h('tr', {}, h('td', { colspan: cot.length, class: 'nc-trong' }, 'Không có dữ liệu')))));

    function hop(tieuDe, rong = 760) {
        document.getElementById('nc-hop')?.remove();
        const than = h('div', { class: 'nc-than' }, 'Đang tải...');
        const nen = h('div', { id: 'nc-hop' }, h('div', { class: 'nc-khung', style: `max-width:${rong}px` },
            h('div', { class: 'nc-dau' }, h('b', {}, tieuDe), nut('✕', () => nen.remove(), 'nc-xam')), than));
        document.body.appendChild(nen);
        return than;
    }
    const ve = (than, ...con) => { than.textContent = ''; than.append(...con.flat().filter(Boolean)); };
    const thieuSql = (than, loi) => ve(than, h('p', { class: 'nc-do' }, 'Không tải được: ' + loi.message),
        h('p', {}, 'Nếu chưa chạy file nang_cap.sql trong Supabase > SQL Editor thì hãy chạy trước.'));

    function inTrang(tieuDe, noiDung) {
        const w = window.open('', '_blank');
        if (!w) { alert('Trình duyệt đang chặn cửa sổ in. Hãy cho phép cửa sổ bật lên rồi thử lại.'); return; }
        w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(tieuDe)}</title><style>
            body{font-family:"Times New Roman",serif;padding:24px;font-size:13pt;line-height:1.55}
            h2{text-align:center;margin:12px 0}table{width:100%;border-collapse:collapse;margin:10px 0}
            th,td{border:1px solid #333;padding:5px 8px;text-align:left}
            .ky{display:flex;justify-content:space-around;text-align:center;margin-top:28px;padding-bottom:80px}</style></head><body>
            <div><b>CÔNG TY TNHH TƯ VẤN - ĐO ĐẠC ĐIỀN THỊNH</b><br>Chi nhánh U Minh Thượng</div>
            ${noiDung}<script>window.print();<\/script></body></html>`);
        w.document.close();
    }

    // Tải hết các dòng của một bảng (Supabase chỉ trả tối đa 1000 dòng mỗi lần)
    async function taiHet(tenBang, cot = '*', loc) {
        const kq = [];
        while (true) {
            let q = sbClient.from(tenBang).select(cot).order(tenBang === 'wg_cong_no' ? 'ho_so_id' : 'id').range(kq.length, kq.length + 999);
            if (loc) q = loc(q);
            const { data, error } = await q;
            if (error) throw error;
            if (!data?.length) return kq;
            kq.push(...data);
        }
    }

    // ---------- 1. Làm sạch dữ liệu hiển thị ----------
    const goc_mapRow = mapRowFromDb;
    mapRowFromDb = function (row) {
        const hs = goc_mapRow(lamSach(row));
        hs.filesPdf = (Array.isArray(hs.filesPdf) ? hs.filesPdf : [])
            .map(f => ({ ...f, url: /^https:\/\//i.test(f.url || '') ? f.url : '' }));
        hs.hanXong = row.han_xong || '';
        hs.xongLuc = row.xong_luc || '';
        return hs;
    };

    // ---------- 2. Mở file PDF bằng đường dẫn có thời hạn ----------
    async function moFileKin(kho, duongDan) {
        const cuaSo = window.open('', '_blank'); // mở ngay khi bấm để trình duyệt không chặn
        const { data, error } = await sbClient.storage.from(kho).createSignedUrl(duongDan, 600);
        if (error) { cuaSo?.close(); alert('Không mở được file: ' + error.message); return; }
        if (cuaSo) cuaSo.location = data.signedUrl; else location.href = data.signedUrl;
    }
    document.addEventListener('click', e => {
        const a = e.target.closest?.('a[href]');
        const m = a?.getAttribute('href').match(/\/storage\/v1\/object\/public\/ho-so-pdf\/([^?#]+)/);
        if (!m) return;
        e.preventDefault();
        e.stopPropagation();
        moFileKin(KHO_PDF, decodeURIComponent(m[1]));
    }, true);

    // ---------- 3. Mẫu in Word dùng chung ----------
    const duLieuMau = new Map();
    const goc_taiMauMay = taiDanhSachMauWord;
    let mauMayChu = false;

    taiDanhSachMauWord = async function (veLai = false) {
        if (!window.currentUserProfile) return goc_taiMauMay(veLai);
        const { data, error } = await sbClient.from('wg_mau_in').select('*').order('ten');
        if (error) return goc_taiMauMay(veLai); // chưa chạy SQL: dùng mẫu trên máy
        mauMayChu = true;
        const ds = [];
        for (const m of data) {
            if (!duLieuMau.has(m.duong_dan)) {
                const tai = await sbClient.storage.from(KHO_MAU).download(m.duong_dan);
                if (tai.error) continue;
                duLieuMau.set(m.duong_dan, await tai.data.arrayBuffer());
            }
            ds.push({ id: m.id, name: lamSach(m.ten), fileName: lamSach(m.ten_file), path: m.duong_dan, data: duLieuMau.get(m.duong_dan) });
        }
        customTemplates = ds;
        if (veLai) hienThiModalChonMau();
        capNhatNutDuaMau();
    };

    async function luuMauLenMayChu(ten, tenFile, duLieu) {
        const path = `${Date.now()}_${Math.floor(Math.random() * 1e6)}.docx`;
        const up = await sbClient.storage.from(KHO_MAU).upload(path, new Blob([duLieu]),
            { contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
        if (up.error) throw up.error;
        const them = await sbClient.from('wg_mau_in').insert({ ten, ten_file: tenFile, duong_dan: path });
        if (them.error) throw them.error;
    }

    const goc_themMau = themMauInMoi;
    themMauInMoi = async function () {
        if (!mauMayChu) return goc_themMau();
        if (!la('admin')) { alert('Chỉ Quản trị mới được thêm mẫu Word!'); return; }
        const oTen = document.getElementById('newTemplateName'), oFile = document.getElementById('newTemplateFile');
        const ten = oTen.value.trim(), file = oFile.files[0];
        if (!ten || !file) { alert('Vui lòng nhập tên và chọn file .docx!'); return; }
        try {
            await luuMauLenMayChu(ten, file.name, await file.arrayBuffer());
        } catch (e) { alert('Không tải được mẫu lên: ' + e.message); return; }
        oTen.value = ''; oFile.value = '';
        document.getElementById('addTemplateBox').style.display = 'none';
        await taiDanhSachMauWord(true);
        alert(`Đã thêm mẫu "${ten}". Mọi máy đều dùng được.`);
    };

    const goc_xoaMau = xoaMauIn;
    xoaMauIn = async function (id, event) {
        if (!mauMayChu) return goc_xoaMau(id, event);
        event.stopPropagation();
        if (!la('admin') || !confirm('Bạn có chắc muốn xóa mẫu in này cho tất cả các máy?')) return;
        const m = customTemplates.find(t => t.id === id);
        const { error } = await sbClient.from('wg_mau_in').delete().eq('id', id);
        if (error) { alert('Không xóa được: ' + error.message); return; }
        if (m?.path) await sbClient.storage.from(KHO_MAU).remove([m.path]);
        await taiDanhSachMauWord(true);
    };

    function mauTrenMay() {
        return new Promise(xong => {
            if (!db) return xong([]);
            const q = db.transaction(['templates'], 'readonly').objectStore('templates').getAll();
            q.onsuccess = () => xong(q.result || []);
            q.onerror = () => xong([]);
        });
    }

    async function capNhatNutDuaMau() {
        document.getElementById('nc-dua-mau')?.remove();
        if (!mauMayChu || !la('admin')) return;
        const daCo = new Set(customTemplates.map(t => t.name));
        const thieu = (await mauTrenMay()).filter(t => !daCo.has(lamSach(t.name)));
        const khung = document.getElementById('templateContainer');
        if (!thieu.length || !khung || document.getElementById('nc-dua-mau')) return;
        const b = nut(`⬆ Đưa ${thieu.length} mẫu trên máy này lên máy chủ`, async () => {
            b.disabled = true;
            try {
                for (const t of thieu) await luuMauLenMayChu(t.name, t.fileName, t.data);
            } catch (e) { alert('Lỗi khi đưa mẫu lên: ' + e.message); }
            await taiDanhSachMauWord(true);
        });
        b.id = 'nc-dua-mau';
        khung.after(b);
    }

    // ---------- 4. Hạn xử lý ----------
    const chuaXong = hs => hs.hanXong && !hs.xongLuc && hs.trangThai !== '4';
    const soNgayCon = hs => Math.round((new Date(hs.hanXong) - new Date(homNay())) / 86400000);
    const cuaToi = hs => chuanTen(hs.nguoiThucHien) === chuanTen(toi().full_name);
    const dsHan = () => danhSachHoSoData.filter(x => chuaXong(x) && (la('admin') || cuaToi(x))).sort((a, b) => a.hanXong.localeCompare(b.hanXong));

    function nhanHan(hs) {
        const n = soNgayCon(hs);
        return h('span', { class: n < 0 ? 'nc-do' : n <= 3 ? 'nc-cam' : '' },
            n < 0 ? `Quá hạn ${-n} ngày` : n === 0 ? 'Hết hạn hôm nay' : `Còn ${n} ngày`);
    }

    async function capNhatHoSo(id, thayDoi) {
        const { data, error } = await sbClient.from('ho_so_dia_chinh').update(thayDoi).eq('id', id).select('id');
        if (error || !data?.length) { alert('Không cập nhật được: ' + (error?.message || 'bạn không được giao hồ sơ này')); return false; }
        await taiHoSoTuSupabase();
        return true;
    }

    function moHan() {
        const than = hop('⏰ Hồ sơ đang có hạn');
        const ds = dsHan();
        ve(than, bang(['Mã HS', 'Chủ đất', 'Người làm', 'Hạn', 'Tình trạng', ''], ds.map(x => [
            nut(x.id, () => { document.getElementById('nc-hop').remove(); xemChiTietHoSo(x.id); }, 'nc-xam'),
            x.chuDat || '-', x.nguoiThucHien || '-', ngayVN(x.hanXong), nhanHan(x),
            duocSuaHoSo(x) ? nut('✅ Đã xong', async () => { if (await capNhatHoSo(x.id, { xong_luc: new Date().toISOString() })) moHan(); }, 'nc-xanh') : ''
        ])));
    }

    function datHan(id) {
        const hs = timHs(id);
        const than = hop(`📅 Hạn xử lý hồ sơ ${id}`, 420);
        const o = h('input', { type: 'date', class: 'nc-o', value: hs.hanXong });
        const luu = async thayDoi => { if (await capNhatHoSo(id, thayDoi)) { document.getElementById('nc-hop').remove(); capNhatNutHoSo(); } };
        ve(than, h('p', {}, hs.xongLuc ? `Đã báo xong lúc ${gioVN(hs.xongLuc)}` : hs.hanXong ? `Hạn hiện tại: ${ngayVN(hs.hanXong)}` : 'Chưa đặt hạn'), o,
            h('div', { class: 'nc-hang' },
                nut('Lưu hạn', () => luu({ han_xong: o.value || null, xong_luc: null })),
                !hs.xongLuc && nut('✅ Đã xong', () => luu({ xong_luc: new Date().toISOString() }), 'nc-xanh')));
    }

    // ---------- 5. Công nợ, phiếu thu ----------
    async function taiCongNo() {
        const [gia, thu] = await Promise.all([taiHet('wg_cong_no'), taiHet('wg_thu_tien')]);
        const daThu = {};
        thu.forEach(t => { daThu[t.ho_so_id] = (daThu[t.ho_so_id] || 0) + Number(t.so_tien); });
        return { gia: Object.fromEntries(gia.map(g => [g.ho_so_id, Number(g.gia)])), thu: lamSach(thu), daThu };
    }

    function inPhieuThu(hs, phieu, gia, tongDaThu) {
        inTrang('Phiếu thu ' + hs.id, `<h2>PHIẾU THU TIỀN</h2>
            <p style="text-align:center"><i>Số: PT${esc(phieu.id)} - Ngày ${esc(ngayVN(phieu.ngay))}</i></p>
            <p><b>Người nộp:</b> ${esc(hs.chuDat)} &nbsp; <b>SĐT:</b> ${esc(hs.sdt || '........')}</p>
            <p><b>Địa chỉ:</b> ${esc(hs.diaChi)}</p>
            <p><b>Nội dung:</b> Thu tiền hồ sơ ${esc(hs.id)}, tờ ${esc(hs.soTo || '...')} thửa ${esc(hs.soThua || '...')}${phieu.ghi_chu ? ' - ' + esc(phieu.ghi_chu) : ''}</p>
            <p><b>Số tiền thu lần này: ${tien(phieu.so_tien)}</b></p>
            <table><tr><th>Tổng tiền hồ sơ</th><td>${tien(gia)}</td></tr><tr><th>Đã thu</th><td>${tien(tongDaThu)}</td></tr>
            <tr><th>Còn lại</th><td>${tien(gia - tongDaThu)}</td></tr></table>
            <div class="ky"><div><b>Người nộp tiền</b><br><i>(Ký, ghi rõ họ tên)</i></div><div><b>Người thu tiền</b><br><i>(Ký, ghi rõ họ tên)</i></div></div>`);
    }

    async function moThuTien(id) {
        const hs = timHs(id);
        const than = hop(`💵 Thu tiền hồ sơ ${id} - ${hs.chuDat}`);
        let cn;
        try { cn = await taiCongNo(); } catch (e) { return thieuSql(than, e); }
        const daCoGia = id in cn.gia;
        const gia = daCoGia ? cn.gia[id] : tinhTienBanVe(hs.dienTich).gia;
        const phieu = cn.thu.filter(t => t.ho_so_id === id).sort((a, b) => a.id - b.id);
        const daThu = cn.daThu[id] || 0;
        const oGia = h('input', { class: 'nc-o', inputmode: 'numeric', value: gia.toLocaleString('vi-VN') });
        const oTien = h('input', { class: 'nc-o', inputmode: 'numeric', placeholder: 'Số tiền thu' });
        const oGhi = h('input', { class: 'nc-o', placeholder: 'Ghi chú (tạm ứng, chuyển khoản...)' });
        const luuGia = async () => {
            const { error } = await sbClient.from('wg_cong_no').upsert({ ho_so_id: id, gia: soTien(oGia.value) });
            if (error) alert('Không lưu được giá: ' + error.message);
            return !error;
        };
        const thuTien = async e => {
            const so = soTien(oTien.value);
            if (!so) { alert('Nhập số tiền thu'); return; }
            if (so > soTien(oGia.value) - daThu && !confirm('Số tiền thu lớn hơn số còn lại. Vẫn ghi?')) return;
            e.target.disabled = true;
            if (await luuGia()) {
                const { error } = await sbClient.from('wg_thu_tien').insert({ ho_so_id: id, so_tien: so, ghi_chu: oGhi.value.trim(), nguoi_thu: toi().full_name || '' });
                if (error) alert('Không ghi được phiếu thu: ' + error.message);
            }
            moThuTien(id);
        };
        ve(than,
            h('label', {}, daCoGia ? 'Tổng tiền hồ sơ (đ)' : 'Tổng tiền hồ sơ (đang gợi ý theo diện tích, sửa nếu khác)'),
            h('div', { class: 'nc-hang' }, oGia, nut('Lưu giá', async () => { if (await luuGia()) moThuTien(id); })),
            h('p', {}, 'Đã thu: ', h('b', {}, tien(daThu)), ' - Còn lại: ', h('b', { class: gia > daThu ? 'nc-do' : 'nc-la' }, tien(gia - daThu))),
            h('div', { class: 'nc-hang' }, oTien, oGhi, nut('➕ Thu tiền', thuTien, 'nc-xanh')),
            bang(['Số phiếu', 'Ngày', 'Số tiền', 'Người thu', 'Ghi chú', ''], phieu.map(p => [
                'PT' + p.id, ngayVN(p.ngay), tien(p.so_tien), p.nguoi_thu, p.ghi_chu,
                h('span', { class: 'nc-hang' },
                    nut('🖨', () => inPhieuThu(hs, p, gia, phieu.filter(x => x.id <= p.id).reduce((t, x) => t + Number(x.so_tien), 0)), 'nc-xam'),
                    la('admin') && nut('Xóa', async () => {
                        if (!confirm(`Xóa phiếu PT${p.id} (${tien(p.so_tien)})?`)) return;
                        const { error } = await sbClient.from('wg_thu_tien').delete().eq('id', p.id);
                        if (error) alert('Không xóa được: ' + error.message);
                        moThuTien(id);
                    }, 'nc-dodo'))
            ])));
    }

    async function moCongNo() {
        const than = hop('💵 Khách còn nợ', 860);
        let cn;
        try { cn = await taiCongNo(); } catch (e) { return thieuSql(than, e); }
        const ds = Object.keys(cn.gia).map(id => ({ id, hs: timHs(id), gia: cn.gia[id], thu: cn.daThu[id] || 0 }))
            .filter(x => x.gia > x.thu).sort((a, b) => (b.gia - b.thu) - (a.gia - a.thu));
        const tong = ds.reduce((t, x) => t + x.gia - x.thu, 0);
        const inDs = () => inTrang('Công nợ', `<h2>DANH SÁCH KHÁCH CÒN NỢ - ${ngayVN(homNay())}</h2><table>
            <tr><th>Mã HS</th><th>Chủ đất</th><th>SĐT</th><th>Tổng tiền</th><th>Đã thu</th><th>Còn nợ</th></tr>
            ${ds.map(x => `<tr><td>${esc(x.id)}</td><td>${esc(x.hs?.chuDat || '(đã xóa)')}</td><td>${esc(x.hs?.sdt)}</td><td>${tien(x.gia)}</td><td>${tien(x.thu)}</td><td>${tien(x.gia - x.thu)}</td></tr>`).join('')}
            </table><p><b>Tổng còn nợ: ${tien(tong)}</b></p>`);
        ve(than, h('p', {}, `${ds.length} hồ sơ còn nợ, tổng `, h('b', { class: 'nc-do' }, tien(tong)), ' ', nut('🖨 In danh sách', inDs, 'nc-xam')),
            bang(['Mã HS', 'Chủ đất', 'SĐT', 'Tổng tiền', 'Đã thu', 'Còn nợ', ''], ds.map(x => [
                x.id, x.hs?.chuDat || '(đã xóa)', x.hs?.sdt || '-', tien(x.gia), tien(x.thu), tien(x.gia - x.thu),
                x.hs ? nut('Thu', () => moThuTien(x.id), 'nc-xanh') : ''
            ])),
            h('p', { class: 'nc-mo' }, 'Chỉ tính những hồ sơ đã bấm "Lưu giá" hoặc đã có phiếu thu.'));
    }

    // ---------- Thực thu - chi theo tháng ----------
    async function thuChiThang(thang) {
        const [thu, chi] = await Promise.all([taiHet('wg_thu_tien'), taiHet('wg_chi_thang')]);
        const t = lamSach(thu.filter(x => String(x.ngay).startsWith(thang)));
        const c = lamSach(chi.filter(x => x.thang === thang));
        return { t, c, tongThu: t.reduce((s, x) => s + Number(x.so_tien), 0), tongChi: c.reduce((s, x) => s + Number(x.so_tien), 0) };
    }

    function inThucThu(thang, d) {
        const [nam, th] = thang.split('-');
        inTrang('Thu chi thực tế ' + thang, `<h2>BÁO CÁO THU - CHI THỰC TẾ THÁNG ${esc(th)}/${esc(nam)}</h2>
            <h3>Khoản thu</h3><table><tr><th>Ngày</th><th>Phiếu</th><th>Hồ sơ</th><th>Người thu</th><th>Số tiền</th></tr>
            ${d.t.sort((a, b) => a.ngay.localeCompare(b.ngay)).map(x => `<tr><td>${ngayVN(x.ngay)}</td><td>PT${esc(x.id)}</td><td>${esc(x.ho_so_id)} - ${esc(timHs(x.ho_so_id)?.chuDat)}</td><td>${esc(x.nguoi_thu)}</td><td>${tien(x.so_tien)}</td></tr>`).join('')}</table>
            <h3>Khoản chi</h3><table><tr><th>Nội dung</th><th>Số tiền</th></tr>
            ${d.c.map(x => `<tr><td>${esc(x.noi_dung)}</td><td>${tien(x.so_tien)}</td></tr>`).join('')}</table>
            <p><b>Tổng thu: ${tien(d.tongThu)}<br>Tổng chi: ${tien(d.tongChi)}<br>Còn lại: ${tien(d.tongThu - d.tongChi)}</b></p>`);
    }

    // Báo cáo cũ tính theo diện tích: chèn thêm số tiền thực thu
    const goc_bcThuChi = moBaoCaoThuChiThang;
    moBaoCaoThuChiThang = async function (...a) {
        await goc_bcThuChi(...a);
        const modal = document.getElementById('modal-bc-thuchi');
        if (!modal) return;
        const thang = a[0] || modal.querySelector('input[type="month"]')?.value || homNay().slice(0, 7);
        let d;
        try { d = await thuChiThang(thang); } catch (_) { return; }
        modal.firstElementChild.prepend(h('div', { class: 'nc-ghi' },
            h('div', {}, `THỰC TẾ tháng ${thang.split('-').reverse().join('/')}: thu `, h('b', {}, tien(d.tongThu)), ', chi ', h('b', {}, tien(d.tongChi)), ', còn lại ', h('b', {}, tien(d.tongThu - d.tongChi))),
            nut('🖨 In thu chi thực tế', () => inThucThu(thang, d), 'nc-xanh'),
            h('div', { class: 'nc-mo' }, 'Phần "thu" trong bảng bên dưới là ước tính theo diện tích.')));
    };

    // ---------- 6. Nhật ký và khôi phục ----------
    const TEN_COT = { chu_dat: 'Chủ đất', cccd: 'CCCD', sdt: 'SĐT', dia_chi: 'Địa chỉ', so_to: 'Số tờ', so_thua: 'Số thửa', dien_tich: 'Diện tích',
        trang_thai: 'Trạng thái', nguoi_thuc_hien: 'Người thực hiện', so_trich_do: 'Số trích đo', toa_do: 'Tọa độ', files_pdf: 'File PDF',
        bien_dong: 'Thông tin biến động', lich_do_dac: 'Lịch đo', muc_dich: 'Loại đất', muc_dich_chinh_ly: 'Thủ tục', han_xong: 'Hạn', xong_luc: 'Báo xong', gia: 'Giá' };

    function moTaNhatKy(k) {
        const cu = lamSach(k.cu), moi = lamSach(k.moi);
        if (k.bang === 'wg_thu_tien') return `${k.hanh_dong === 'DELETE' ? 'Xóa' : 'Lập'} phiếu thu ${tien((moi || cu).so_tien)}`;
        if (k.bang === 'wg_cong_no') return `Giá hồ sơ: ${cu ? tien(cu.gia) + ' → ' : ''}${moi ? tien(moi.gia) : 'đã xóa'}`;
        if (k.hanh_dong === 'INSERT') return 'Tạo hồ sơ';
        if (k.hanh_dong === 'DELETE') return `Xóa hồ sơ (${cu.chu_dat || ''})`;
        const gon = (c, v) => {
            if (v === null || v === undefined || v === '') return '(trống)';
            if (c === 'trang_thai') return TEN_TT[v] || v;
            if (['files_pdf', 'bien_dong', 'toa_do'].includes(c)) return '…';
            return String(v).slice(0, 60);
        };
        return Object.keys(moi).filter(c => c !== 'updated_at' && JSON.stringify(cu[c]) !== JSON.stringify(moi[c]))
            .map(c => `${TEN_COT[c] || c}: ${gon(c, cu[c])} → ${gon(c, moi[c])}`).join('; ');
    }

    async function moNhatKy(hoSoId) {
        const than = hop(hoSoId ? `🕓 Lịch sử hồ sơ ${hoSoId}` : '🕓 Nhật ký thay đổi', 900);
        let q = sbClient.from('wg_nhat_ky').select('*').order('id', { ascending: false }).limit(300);
        if (hoSoId) q = q.eq('ho_so_id', hoSoId);
        const { data, error } = await q;
        if (error) return thieuSql(than, error);
        const veBang = chiXoa => {
            const ds = chiXoa ? chiXoa : data;
            ve(than, !hoSoId && h('div', { class: 'nc-hang' },
                nut('Tất cả thay đổi', () => veBang()),
                nut('🗑 Hồ sơ đã xóa', async () => {
                    const r = await sbClient.from('wg_nhat_ky').select('*').eq('bang', 'ho_so_dia_chinh').eq('hanh_dong', 'DELETE').order('id', { ascending: false }).limit(500);
                    if (r.error) return thieuSql(than, r.error);
                    veBang(r.data);
                }, 'nc-xam')),
                bang(['Lúc', 'Người làm', 'Hồ sơ', 'Nội dung', ''], ds.map(k => [
                    gioVN(k.luc), lamSach(k.nguoi), lamSach(k.ho_so_id), moTaNhatKy(k),
                    k.hanh_dong === 'DELETE' && k.bang === 'ho_so_dia_chinh' && !timHs(k.ho_so_id) ? nut('↩ Khôi phục', async () => {
                        const r = await sbClient.rpc('wg_khoi_phuc', { p_id: k.id });
                        if (r.error) { alert('Không khôi phục được: ' + r.error.message); return; }
                        await taiHoSoTuSupabase();
                        alert('Đã khôi phục hồ sơ ' + k.ho_so_id);
                        moNhatKy(hoSoId);
                    }, 'nc-xanh') : ''
                ])),
                h('p', { class: 'nc-mo' }, 'Nhật ký chỉ ghi từ lúc chạy nang_cap.sql. Hiện 300 thay đổi gần nhất.'));
        };
        veBang();
    }

    // ---------- 7. Hiện trường: chỉ đường, ảnh ----------
    function chiDuong(id) {
        const f = vectorSource.getFeatureById(id) || vectorSource.getFeatures().find(x => String(x.getId()).split('::')[0] === String(id));
        if (!f) { alert('Hồ sơ này chưa có tọa độ trên bản đồ.'); return; }
        const g = f.getGeometry();
        const diem = g.getInteriorPoint ? g.getInteriorPoint().getCoordinates().slice(0, 2) : ol.extent.getCenter(g.getExtent());
        const [lon, lat] = ol.proj.toLonLat(diem, map.getView().getProjection());
        window.open(`https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(7)},${lon.toFixed(7)}`, '_blank');
    }

    // Thu nhỏ ảnh trước khi tải lên cho đỡ tốn dung lượng
    async function thuNho(file) {
        const anh = await createImageBitmap(file);
        const tl = Math.min(1, 1600 / Math.max(anh.width, anh.height));
        const c = h('canvas', { width: Math.round(anh.width * tl), height: Math.round(anh.height * tl) });
        c.getContext('2d').drawImage(anh, 0, 0, c.width, c.height);
        return new Promise((xong, loi) => c.toBlob(b => b ? xong(b) : loi(new Error('Không đọc được ảnh')), 'image/jpeg', 0.82));
    }

    async function moAnh(id) {
        const than = hop(`📷 Ảnh hiện trường ${id}`);
        const thuMuc = tenAnToan(id);
        const { data, error } = await sbClient.storage.from(KHO_ANH).list(thuMuc, { limit: 100, sortBy: { column: 'name', order: 'desc' } });
        if (error) return thieuSql(than, error);
        const duongDan = data.filter(f => f.id).map(f => `${thuMuc}/${f.name}`);
        const ky = duongDan.length ? await sbClient.storage.from(KHO_ANH).createSignedUrls(duongDan, 3600) : { data: [] };
        if (ky.error) return thieuSql(than, ky.error);
        const tai = async e => {
            const files = [...e.target.files];
            ve(than, h('p', {}, `Đang tải ${files.length} ảnh...`));
            for (const [i, f] of files.entries()) {
                try {
                    const up = await sbClient.storage.from(KHO_ANH).upload(`${thuMuc}/${Date.now()}_${i}.jpg`, await thuNho(f), { contentType: 'image/jpeg' });
                    if (up.error) throw up.error;
                } catch (loi) { alert(`Không tải được "${f.name}": ${loi.message}`); }
            }
            moAnh(id);
        };
        const chon = (nhan, chup) => h('label', { class: 'nc-nut' }, nhan,
            h('input', { type: 'file', accept: 'image/*', capture: chup ? 'environment' : null, multiple: !chup, style: 'display:none', onchange: tai }));
        ve(than, h('div', { class: 'nc-hang' }, chon('📸 Chụp ảnh', true), chon('🖼 Chọn ảnh có sẵn', false)),
            !duongDan.length && h('p', { class: 'nc-trong' }, 'Chưa có ảnh nào'),
            h('div', { class: 'nc-luoi' }, (ky.data || []).map((s, i) => h('figure', {},
                h('a', { href: s.signedUrl, target: '_blank', rel: 'noopener' }, h('img', { src: s.signedUrl, loading: 'lazy', alt: 'Ảnh hiện trường' })),
                la('admin') && nut('Xóa', async () => {
                    if (!confirm('Xóa ảnh này?')) return;
                    const r = await sbClient.storage.from(KHO_ANH).remove([duongDan[i]]);
                    if (r.error) alert('Không xóa được: ' + r.error.message);
                    moAnh(id);
                }, 'nc-dodo')))));
    }

    // ---------- 8. Tổng quan ----------
    async function moTongQuan() {
        const than = hop('📊 Tổng quan', 860);
        const ds = danhSachHoSoData;
        const the = (so, nhan, lop = '') => h('div', { class: 'nc-the ' + lop }, h('b', {}, so), h('span', {}, nhan));
        const cot = (nhan, so, max, chu) => h('div', { class: 'nc-cot' }, h('span', {}, nhan),
            h('i', {}, h('u', { style: `width:${max ? Math.round(so / max * 100) : 0}%` })), h('b', {}, chu ?? so));
        const theoTT = Object.entries(TEN_TT).map(([k, v]) => [v, ds.filter(x => x.trangThai === k).length]);
        const nv = {};
        ds.forEach(x => {
            const ten = x.nguoiThucHien || '(chưa giao)';
            const o = nv[chuanTen(ten)] ||= { ten, tong: 0, dang: 0, tre: 0 };
            o.tong++;
            if (x.trangThai !== '4') o.dang++;
            if (chuaXong(x) && soNgayCon(x) < 0) o.tre++;
        });
        const phan = [
            h('div', { class: 'nc-thes' }, the(ds.length, 'Tổng hồ sơ'), the(ds.filter(x => x.trangThai !== '4').length, 'Đang làm'),
                the(ds.filter(x => chuaXong(x) && soNgayCon(x) < 0).length, 'Quá hạn', 'nc-do'), the(ds.filter(x => chuaXong(x) && soNgayCon(x) >= 0 && soNgayCon(x) <= 3).length, 'Sắp đến hạn', 'nc-cam')),
            h('h4', {}, 'Theo trạng thái'), ...theoTT.map(([n, s]) => cot(n, s, ds.length)),
            h('h4', {}, 'Theo nhân viên'), bang(['Nhân viên', 'Tổng', 'Đang làm', 'Quá hạn'],
                Object.values(nv).sort((a, b) => b.dang - a.dang).map(o => [o.ten, o.tong, o.dang, o.tre ? h('b', { class: 'nc-do' }, o.tre) : 0]))
        ];
        if (la('admin', 'tiep_nhan')) {
            try {
                const [cn, chi] = await Promise.all([taiCongNo(), taiHet('wg_chi_thang')]);
                const nay = new Date();
                const thang = Array.from({ length: 6 }, (_, i) => {
                    const d = new Date(nay.getFullYear(), nay.getMonth() - 5 + i, 1);
                    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
                });
                const so = thang.map(m => ({ m, thu: cn.thu.filter(x => String(x.ngay).startsWith(m)).reduce((s, x) => s + Number(x.so_tien), 0),
                    chi: chi.filter(x => x.thang === m).reduce((s, x) => s + Number(x.so_tien), 0) }));
                const max = Math.max(1, ...so.map(x => x.thu));
                const no = Object.keys(cn.gia).reduce((s, k) => s + Math.max(0, cn.gia[k] - (cn.daThu[k] || 0)), 0);
                phan.push(h('h4', {}, 'Tiền thực thu 6 tháng gần đây'),
                    ...so.map(x => cot(x.m.split('-').reverse().join('/'), x.thu, max, `${tien(x.thu)} (chi ${tien(x.chi)})`)),
                    h('p', {}, 'Khách còn nợ: ', h('b', { class: 'nc-do' }, tien(no))));
            } catch (e) { phan.push(h('p', { class: 'nc-do' }, 'Chưa có số liệu tiền: ' + e.message)); }
        }
        ve(than, ...phan);
    }

    // ---------- 9. Sao lưu ----------
    async function lietKe(kho, thuMuc = '') {
        const kq = [];
        for (let tu = 0; ; tu += 100) {
            const { data, error } = await sbClient.storage.from(kho).list(thuMuc, { limit: 100, offset: tu });
            if (error) throw error;
            for (const f of data) {
                const path = thuMuc ? `${thuMuc}/${f.name}` : f.name;
                if (f.id) kq.push(path); else kq.push(...await lietKe(kho, path));
            }
            if (data.length < 100) return kq;
        }
    }

    function moSaoLuu() {
        const than = hop('💾 Sao lưu dữ liệu về máy', 480);
        const kemFile = h('input', { type: 'checkbox', checked: true });
        const tienDo = h('p', {});
        const chay = async e => {
            e.target.disabled = true;
            const loi = [];
            try {
                const zip = new PizZip();
                let hoSo = [];
                for (const b of ['ho_so_dia_chinh', 'employees', 'wg_ban_giao', 'wg_chi_thang', 'wg_cong_no', 'wg_thu_tien', 'wg_mau_in', 'wg_nhat_ky']) {
                    tienDo.textContent = 'Đang lấy bảng ' + b + '...';
                    try {
                        const d = await taiHet(b);
                        if (b === 'ho_so_dia_chinh') hoSo = d;
                        zip.file(`du-lieu/${b}.json`, JSON.stringify(d, null, 1));
                    } catch (x) { loi.push(`${b}: ${x.message}`); }
                }
                if (hoSo.length) { // bản mở được bằng Excel
                    const cot = [...new Set(hoSo.flatMap(Object.keys))];
                    const o = v => {
                        let s = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
                        if (/^[=+\-@]/.test(s)) s = "'" + s; // không để Excel chạy công thức
                        return `"${s.replace(/"/g, '""')}"`;
                    };
                    zip.file('ho-so.csv', '\ufeff' + [cot, ...hoSo.map(r => cot.map(c => r[c]))].map(r => r.map(o).join(',')).join('\r\n'));
                }
                if (kemFile.checked) for (const kho of [KHO_PDF, KHO_MAU, KHO_ANH]) {
                    try {
                        const ds = await lietKe(kho);
                        for (const [i, p] of ds.entries()) {
                            tienDo.textContent = `Đang tải ${kho}: ${i + 1}/${ds.length}`;
                            const r = await sbClient.storage.from(kho).download(p);
                            if (r.error) loi.push(`${p}: ${r.error.message}`);
                            else zip.file(`${kho}/${p}`, new Uint8Array(await r.data.arrayBuffer()), { binary: true });
                        }
                    } catch (x) { loi.push(`${kho}: ${x.message}`); }
                }
                tienDo.textContent = 'Đang đóng gói...';
                saveAs(zip.generate({ type: 'blob', compression: 'STORE' }), `SaoLuu_DiaChinh_${homNay()}.zip`);
                localStorage.setItem('nc_sao_luu', homNay());
                tienDo.textContent = loi.length ? `Xong, nhưng thiếu ${loi.length} mục: ${loi.slice(0, 5).join(' | ')}` : `Xong: ${hoSo.length} hồ sơ. Hãy chép file zip ra USB hoặc ổ khác.`;
            } catch (x) { tienDo.textContent = 'Lỗi sao lưu: ' + x.message; }
            e.target.disabled = false;
        };
        let lanCuoi = '';
        try { lanCuoi = localStorage.getItem('nc_sao_luu') || ''; } catch (_) {}
        ve(than, h('p', {}, lanCuoi ? `Lần sao lưu gần nhất trên máy này: ${ngayVN(lanCuoi)}` : 'Máy này chưa sao lưu lần nào.'),
            h('label', {}, kemFile, ' Kèm file PDF, mẫu in và ảnh'), h('div', { class: 'nc-hang' }, nut('Tải bản sao lưu', chay, 'nc-xanh')), tienDo,
            h('p', { class: 'nc-mo' }, 'File zip chứa thông tin cá nhân của khách. Nên cất ở nơi an toàn.'));
    }

    // ---------- Gắn nút vào giao diện ----------
    const thanhNut = [
        ['📊 Tổng quan', moTongQuan, ['admin', 'ky_thuat', 'tiep_nhan']],
        ['⏰ Hạn', moHan, ['admin', 'ky_thuat', 'tiep_nhan'], 'nc-nut-han'],
        ['💵 Công nợ', moCongNo, ['admin', 'tiep_nhan']],
        ['🕓 Nhật ký', () => moNhatKy(), ['admin']],
        ['💾 Sao lưu', moSaoLuu, ['admin']]
    ];
    const vung = document.querySelector('.table-topbar > div');
    const dong = vung.querySelector('.btn-close-drawer');
    thanhNut.forEach(([nhan, xuLy, vaiTro, ma]) => {
        const b = h('button', { type: 'button', class: 'btn-export nc-top', 'data-allow': vaiTro.join(','), id: ma || null, onclick: xuLy }, nhan);
        vung.insertBefore(b, dong);
    });
    function capNhatThanhNut() {
        document.querySelectorAll('.nc-top').forEach(b => { b.style.display = b.dataset.allow.split(',').includes(toi().role) ? '' : 'none'; });
        const n = dsHan().filter(x => soNgayCon(x) <= 3).length;
        const b = document.getElementById('nc-nut-han');
        b.textContent = n ? `⏰ Hạn (${n})` : '⏰ Hạn';
        b.style.background = n ? '#dc2626' : '';
    }

    const goc_nutHoSo = capNhatNutHoSo;
    capNhatNutHoSo = function () {
        goc_nutHoSo();
        const o = document.getElementById('hoSoId');
        if (o.getAttribute('data-edit-mode') !== 'true') return;
        const id = o.getAttribute('data-old-id');
        const hs = timHs(id);
        if (!hs) return;
        const khung = document.getElementById('hoSoActions');
        const them = (nhan, xuLy) => khung.appendChild(h('button', { type: 'button', class: 'btn-act nc-them', onclick: xuLy }, nhan));
        them('🧭 Chỉ đường', () => chiDuong(id));
        them('📷 Ảnh', () => moAnh(id));
        if (duocSuaHoSo(hs)) them(hs.xongLuc ? '📅 Hạn ✅' : '📅 Hạn', () => datHan(id));
        if (la('admin', 'tiep_nhan')) them('💵 Thu tiền', () => moThuTien(id));
        if (la('admin')) them('🕓 Lịch sử', () => moNhatKy(id));
    };

    let nguoiDaNap = null;
    const goc_taiHoSo = taiHoSoTuSupabase;
    taiHoSoTuSupabase = async function (...a) {
        await goc_taiHoSo(...a);
        if (!window.currentUserProfile) return;
        capNhatThanhNut();
        if (nguoiDaNap !== toi().id) {
            nguoiDaNap = toi().id;
            taiDanhSachMauWord();
        }
    };

    const goc_moIn = moModalInHoSo;
    moModalInHoSo = function (id) { goc_moIn(id); capNhatNutDuaMau(); };

    // ---------- Giao diện ----------
    // iPhone tự phóng to khi chạm vào ô nhập và không thu lại, làm giao diện bị lệch. Chặn việc đó (vẫn zoom bằng 2 ngón được).
    if (/iPhone|iPad|iPod/.test(navigator.userAgent)) {
        document.querySelector('meta[name="viewport"]')?.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1');
    }
    document.head.appendChild(h('style', {}, `
        #nc-hop{position:fixed;inset:0;z-index:3500;background:rgba(15,23,42,.6);display:flex;align-items:center;justify-content:center;padding:10px}
        #nc-hop .nc-khung{background:#fff;color:#0f172a;border-radius:10px;width:100%;max-height:92vh;display:flex;flex-direction:column;font-size:13px}
        #nc-hop .nc-dau{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:12px 16px;border-bottom:1px solid #e2e8f0;font-size:15px}
        #nc-hop .nc-than{padding:14px 16px;overflow:auto}
        .nc-nut{display:inline-block;background:#2563eb;color:#fff;border:0;border-radius:6px;padding:7px 12px;font-size:12.5px;font-weight:700;cursor:pointer;white-space:nowrap}
        .nc-nut:disabled{opacity:.5}.nc-nut.nc-xanh{background:#15803d}.nc-nut.nc-xam{background:#e2e8f0;color:#334155}.nc-nut.nc-dodo{background:#dc2626}
        .nc-hang{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:6px 0}
        .nc-o{flex:1;min-width:140px;padding:8px;border:1px solid #cbd5e1;border-radius:6px;font-size:14px}
        .nc-cuon{overflow-x:auto;margin-top:8px}.nc-bang{width:100%;border-collapse:collapse;font-size:12.5px}
        .nc-bang th{background:#0f172a;color:#fff;text-align:left;padding:6px}.nc-bang td{padding:6px;border-bottom:1px solid #e2e8f0;vertical-align:top}
        .nc-trong{text-align:center;color:#64748b}.nc-mo{color:#64748b;font-size:11.5px}
        .nc-do,.nc-do b{color:#dc2626;font-weight:700}.nc-cam,.nc-cam b{color:#d97706;font-weight:700}.nc-la{color:#15803d}
        .nc-ghi{background:#ecfdf5;border:1px solid #6ee7b7;border-radius:8px;padding:10px;margin-bottom:10px;font-size:13px;color:#064e3b;display:flex;flex-direction:column;gap:6px;align-items:flex-start}
        .nc-thes{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px}
        .nc-the{border:1px solid #e2e8f0;border-radius:8px;padding:10px;display:flex;flex-direction:column}.nc-the b{font-size:24px}
        .nc-cot{display:grid;grid-template-columns:90px 1fr auto;gap:8px;align-items:center;margin:4px 0}
        .nc-cot i{background:#f1f5f9;border-radius:4px;height:14px;display:block}.nc-cot u{display:block;height:100%;background:#2563eb;border-radius:4px}
        .nc-luoi{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:8px}.nc-luoi figure{margin:0}
        .nc-luoi img{width:100%;height:130px;object-fit:cover;border-radius:6px;display:block;margin-bottom:4px}
        #nc-dua-mau{margin-top:8px}
        #modal-bc-thuchi,#modal-bc-tiendo{z-index:3400!important}
        .btn-act.nc-them{background:#334155}
        #hoSoActions{flex-wrap:wrap}
        @media (max-width:700px){
            input,select,textarea{font-size:16px!important}
            .topbar{height:auto;flex-wrap:wrap;gap:6px;padding:7px 8px;top:6px;left:6px;right:6px}
            .topbar .brand{display:none}
            .header-actions{width:100%;justify-content:flex-end;gap:5px}
            .user-badge{margin-right:auto}
            .user-badge{max-width:160px;overflow:hidden;text-overflow:ellipsis}
            .top-search-wrap{order:3;flex:1 1 100%;max-width:none}
            .map-tools{top:100px;left:6px;right:6px;display:flex;flex-wrap:wrap;justify-content:stretch}
            .map-tools .tool-btn{flex:1 1 22%;padding:8px 2px;font-size:12px;white-space:nowrap}
            .map-switch{top:auto;right:8px;bottom:78px;padding:8px 10px;font-size:13px}
            .floating-triggers{top:auto;left:8px;right:8px;bottom:14px;flex-wrap:nowrap}
            .floating-triggers .trigger-btn{flex:1;justify-content:center;padding:14px 6px;font-size:14px;white-space:nowrap}

            /* Form hồ sơ: tràn màn hình */
            #leftDrawer.left-drawer{top:0!important;left:0!important;width:100vw!important;max-width:100vw!important;height:100%!important;max-height:100%!important;border-radius:0;transform:none!important}
            #leftDrawer .form-row{flex-wrap:wrap}
            #leftDrawer .form-row .form-group{min-width:130px}
            #hoSoActions{display:grid;grid-template-columns:repeat(4,1fr);gap:5px}
            #hoSoActions .btn-act{margin:0;padding:9px 2px;font-size:12px}

            /* Danh sách hồ sơ: mỗi hồ sơ là một thẻ */
            .table-container{left:0;right:0;bottom:0;height:82%;max-height:82%;border-radius:14px 14px 0 0;transform:translateY(105%)}
            .table-topbar{display:block;padding:8px}
            .table-topbar-title{display:block;margin:2px 40px 8px 0;font-size:14px}
            .table-topbar>div{overflow-x:auto;flex-wrap:nowrap}
            .table-topbar>div>button{flex:none;padding:8px 11px;font-size:12px;white-space:nowrap}
            .table-topbar .btn-close-drawer{position:absolute;top:6px;right:8px;width:32px;height:30px;padding:0!important}
            .xa-folder-bar,.status-filter-bar{flex-wrap:nowrap;overflow-x:auto;padding:6px 8px;flex:none}
            .xa-folder-bar>*,.status-filter-bar>*{flex:none;white-space:nowrap}
            .xa-folder-label{display:none}
            .xa-folder-btn,.filter-btn{padding:6px 10px;font-size:12px}
            .table-body{overflow-x:hidden}
            .table-body table,.table-body tbody{display:block;width:100%}
            .table-body thead{display:none}
            .table-body tbody tr{display:grid;grid-template-columns:auto minmax(0,1fr) minmax(0,1fr) auto;column-gap:8px;row-gap:3px;align-items:center;
                margin:8px;padding:10px;border:1px solid #cbd5e1;border-radius:10px;background:#fff;font-size:13px}
            .table-body tbody td{border:0;padding:0!important;max-width:none!important;min-width:0;overflow:hidden;text-overflow:ellipsis;grid-column:auto}
            .table-body td:nth-child(1){grid-area:1/1/6/2;align-self:start}
            .table-body td:nth-child(1) .chk-row{width:20px;height:20px}
            .table-body td:nth-child(2){grid-area:1/2/2/4;font-size:14px}
            .table-body td:nth-child(9){grid-area:1/4;justify-self:end}
            .table-body td:nth-child(6){grid-area:2/2/3/5;font-size:16px;font-weight:700}
            .table-body td:nth-child(4){grid-area:3/2}
            .table-body td:nth-child(5){grid-area:3/3}
            .table-body td:nth-child(5)::before{content:"Tờ/thửa "; color:#64748b}
            .table-body td:nth-child(12){grid-area:3/4;justify-self:end;font-weight:700}
            .table-body td:nth-child(8){grid-area:4/2/5/4}
            .table-body td:nth-child(8)::before{content:"👤 "}
            .table-body td:nth-child(7){grid-area:4/4;justify-self:end}
            .table-body td:nth-child(7)::before{content:"📅 "}
            .table-body td:nth-child(3){grid-area:5/2}
            .table-body td:nth-child(3)::before{content:"Số TĐ: ";color:#64748b;font-weight:400}
            .table-body td:nth-child(13){grid-area:5/3}
            .table-body td:nth-child(14){grid-area:5/4;justify-self:end}
            .table-body td:nth-child(14) .btn-act{padding:9px 18px;font-size:13px;margin:0}
            .table-body td:nth-child(10),.table-body td:nth-child(11){display:none}
            body:not(.role-admin) .table-body td:nth-child(1){display:none}
        }
        .table-container.open{transform:translateY(0)}`));
})();
