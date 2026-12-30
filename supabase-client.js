// File: supabase-client.js
var SUPABASE_URL = globalThis.SUPABASE_URL || 'https://gusbvdubqrzgzgsdpeiv.supabase.co';
var SUPABASE_ANON_KEY = globalThis.SUPABASE_ANON_KEY || 'sb_publishable_BopUTZCUycxuooVmMEzeIw_wQ6I91T6';

var sbClient = globalThis.sbClient || window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storageKey: 'webgis_diachinh_auth'
  }
});
globalThis.sbClient = sbClient;

// Biến toàn cục lưu thông tin phiên làm việc hiện tại
window.currentUser = null;
window.currentUserProfile = null;
window.canEdit = false;
window.canDelete = false;

function xoaSessionAuthLocal() {
  try {
    localStorage.removeItem('webgis_diachinh_auth');
    Object.keys(localStorage).forEach((key) => {
      if (key.startsWith('sb-') && key.endsWith('-auth-token')) {
        localStorage.removeItem(key);
      }
    });
  } catch (_) {}
}

async function layThongTinNhanVien(user) {
  if (!user?.id) return null;

  // 1. Khớp theo auth_user_id (đúng với cấu trúc bảng employees hiện tại)
  const { data, error } = await sbClient
    .from('employees')
    .select('id, auth_user_id, email, full_name, role, is_active')
    .eq('auth_user_id', user.id)
    .maybeSingle();

  if (!error && data) return data;

  // 2. Fallback theo email nếu dòng cũ chưa điền auth_user_id
  if (user.email) {
    const { data: byEmail, error: emailErr } = await sbClient
      .from('employees')
      .select('id, auth_user_id, email, full_name, role, is_active')
      .ilike('email', user.email.trim())
      .maybeSingle();

    if (!emailErr && byEmail) return byEmail;
    if (emailErr) console.warn('Lỗi truy vấn employees theo email:', emailErr.message);
  }

  if (error) console.warn('Lỗi truy vấn employees theo auth_user_id:', error.message);
  return null;
}

function apDungPhanQuyenGiaoDien(role) {
  const normalizedRole = String(role || '').toLowerCase();

  const btnUsers = document.getElementById('btn-open-users');
  if (btnUsers) {
    btnUsers.style.display = normalizedRole === 'admin' ? 'inline-flex' : 'none';
  }

  document.querySelectorAll('[data-allow]').forEach((el) => {
    const allowedRoles = el
      .getAttribute('data-allow')
      .split(',')
      .map((r) => r.trim().toLowerCase());
    const isAllowed = allowedRoles.includes(normalizedRole);

    if (el.id === 'btn-open-users') {
      el.style.display = isAllowed ? 'inline-flex' : 'none';
      return;
    }
    el.style.display = isAllowed ? '' : 'none';
  });
}

// Hàm kiểm tra đăng nhập & tải phân quyền
async function initAuthAndPermissions() {
  const modal = document.getElementById('login-modal');
  const errEl = document.getElementById('login-error');
  if (errEl) errEl.textContent = '';

  const { data: { session }, error: sessionErr } = await sbClient.auth.getSession();

  if (sessionErr || !session || !session.user) {
    window.currentUser = null;
    window.currentUserProfile = null;
    window.canEdit = false;
    window.canDelete = false;
    if (modal) modal.style.display = 'flex';
    return false;
  }

  const emp = await layThongTinNhanVien(session.user);

  if (!emp || emp.is_active === false) {
    const msg = 'Tài khoản chưa được cấp quyền hoặc đã bị khóa trong bảng employees.';
    if (errEl) {
      errEl.textContent = msg;
    } else {
      alert(msg);
    }
    await sbClient.auth.signOut({ scope: 'local' }).catch(() => {});
    xoaSessionAuthLocal();
    if (modal) modal.style.display = 'flex';
    return false;
  }

  const role = String(emp.role || 'tiep_nhan').toLowerCase();
  const profile = {
    id: emp.id,
    auth_user_id: emp.auth_user_id || session.user.id,
    email: emp.email || session.user.email,
    full_name: emp.full_name || session.user.email,
    role,
    is_active: emp.is_active !== false
  };

  window.currentUser = session.user;
  window.currentUserProfile = profile;
  window.canEdit = ['admin', 'ky_thuat', 'tiep_nhan'].includes(role);
  window.canDelete = role === 'admin';

  if (modal) modal.style.display = 'none';

  const userBadge = document.getElementById('user-info-badge');
  if (userBadge) {
    userBadge.textContent = `${profile.full_name} (${role.toUpperCase()})`;
  }

  apDungPhanQuyenGiaoDien(role);
  return true;
}

// Hàm lưu/cập nhật hồ sơ lên Supabase (ưu tiên dùng payload đầy đủ từ index.html)
async function saveParcelToSupabase(parcelData, options = {}) {
  const isEdit = Boolean(options.isEdit);
  const payload = {
    id: parcelData.id || parcelData.maHoSo,
    ma_xa: parcelData.ma_xa || parcelData.maXa || 'VH',
    xa_phuong: parcelData.xa_phuong || parcelData.xaThuMuc || 'Vĩnh Hoà',
    so_to: parcelData.so_to ?? parcelData.soTo ?? '',
    so_thua: parcelData.so_thua ?? parcelData.soThua ?? '',
    chu_dat: parcelData.chu_dat ?? parcelData.chuSuDung ?? parcelData.chuDat ?? '',
    dia_chi: parcelData.dia_chi ?? parcelData.diaChi ?? '',
    dien_tich: String(parcelData.dien_tich ?? parcelData.dienTich ?? '0'),
    toa_do: parcelData.toa_do ?? parcelData.toaDoVN2000 ?? parcelData.toaDo ?? '',
    trang_thai: String(parcelData.trang_thai ?? parcelData.trangThai ?? '1'),
    updated_at: new Date().toISOString()
  };

  if (!isEdit) {
    payload.nguoi_tao = parcelData.nguoi_tao ?? window.currentUserProfile?.id ?? null;
  }

  const query = isEdit
    ? sbClient.from('ho_so_dia_chinh').update(payload).eq('id', payload.id)
    : sbClient.from('ho_so_dia_chinh').upsert([payload], { onConflict: 'id' });

  const { data, error } = await query.select();

  if (error) {
    alert('Lỗi lưu dữ liệu: ' + error.message);
    return null;
  }
  return data?.[0] || null;
}

// Đồng bộ trạng thái khi đăng xuất / hết phiên
sbClient.auth.onAuthStateChange((event, session) => {
  if (event === 'SIGNED_OUT' || !session) {
    window.currentUser = null;
    window.currentUserProfile = null;
    window.canEdit = false;
    window.canDelete = false;
    apDungPhanQuyenGiaoDien('');
    const modal = document.getElementById('login-modal');
    if (modal) modal.style.display = 'flex';
  }
});
