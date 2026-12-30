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
  }

  if (error) console.warn('Lỗi truy vấn employees:', error.message);
  return null;
}

// Hàm kiểm tra đăng nhập & tải phân quyền
async function initAuthAndPermissions() {
  const modal = document.getElementById('login-modal');
  const errEl = document.getElementById('login-error');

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
    if (errEl) {
      errEl.textContent = 'Tài khoản chưa được cấp quyền hoặc đã bị khóa trong bảng employees.';
    } else {
      alert('Tài khoản chưa được cấp quyền trong hệ thống!');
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

  // Hiển thị tên & vai trò lên góc giao diện
  const userBadge = document.getElementById('user-info-badge');
  if (userBadge) {
    userBadge.textContent = `${profile.full_name} (${role.toUpperCase()})`;
  }

  // Ẩn/hiện các công cụ trên WebGIS theo thuộc tính data-allow
  document.querySelectorAll('[data-allow]').forEach(el => {
    const allowedRoles = el.getAttribute('data-allow').split(',').map(r => r.trim().toLowerCase());
    el.style.display = allowedRoles.includes(role) ? '' : 'none';
  });

  return true;
}

// Hàm lưu hồ sơ/tọa độ mới lên Supabase (khớp cột ho_so_dia_chinh)
async function saveParcelToSupabase(parcelData) {
  const payload = {
    id: parcelData.maHoSo || parcelData.id,
    chu_dat: parcelData.chuSuDung || parcelData.chuDat || '',
    so_to: parcelData.soTo || '',
    so_thua: parcelData.soThua || '',
    toa_do: parcelData.toaDoVN2000 || parcelData.toaDo || '',
    nguoi_tao: window.currentUserProfile ? window.currentUserProfile.id : null,
    updated_at: new Date().toISOString()
  };

  const { data, error } = await sbClient
    .from('ho_so_dia_chinh')
    .insert([payload])
    .select();

  if (error) {
    alert('Lỗi lưu dữ liệu: ' + error.message);
    return null;
  }
  return data[0];
}

// Đồng bộ trạng thái khi đăng xuất / hết phiên
sbClient.auth.onAuthStateChange((event, session) => {
  if (event === 'SIGNED_OUT' || !session) {
    window.currentUser = null;
    window.currentUserProfile = null;
    window.canEdit = false;
    window.canDelete = false;
    const modal = document.getElementById('login-modal');
    if (modal) modal.style.display = 'flex';
  }
});
