// File: supabase-client.js
const SUPABASE_URL = 'https://gusbvdubqrzgzgsdpeiv.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_BopUTZCUycxuooVmMEzeIw_wQ6I91T6';

// Khởi tạo client (cần nhúng CDN @supabase/supabase-js@2 ở index.html trước)
const sbClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Biến toàn cục lưu thông tin phiên làm việc hiện tại
window.currentUserProfile = null;

// Hàm kiểm tra đăng nhập & tải phân quyền
async function initAuthAndPermissions() {
  const { data: { session } } = await sbClient.auth.getSession();

  if (!session) {
    const modal = document.getElementById('login-modal');
    if (modal) modal.style.display = 'flex';
    return false;
  }

  // Lấy vai trò từ bảng profiles
  const { data: profile, error } = await sbClient
    .from('profiles')
    .select('*')
    .eq('id', session.user.id)
    .single();

  if (error || !profile) {
    alert('Tài khoản chưa được cấp quyền trong hệ thống!');
    await sbClient.auth.signOut();
    return false;
  }

  window.currentUserProfile = profile;
  const modal = document.getElementById('login-modal');
  if (modal) modal.style.display = 'none';

  // Hiển thị tên & vai trò lên góc giao diện
  const userBadge = document.getElementById('user-info-badge');
  if (userBadge) {
    userBadge.textContent = `${profile.full_name} (${profile.role.toUpperCase()})`;
  }

  // Ẩn/hiện các công cụ trên WebGIS theo thuộc tính data-allow
  document.querySelectorAll('[data-allow]').forEach(el => {
    const allowedRoles = el.getAttribute('data-allow').split(',').map(r => r.trim());
    el.style.display = allowedRoles.includes(profile.role) ? '' : 'none';
  });

  return true;
}

// Hàm lưu hồ sơ/tọa độ mới lên Supabase
async function saveParcelToSupabase(parcelData) {
  const { data, error } = await sbClient
    .from('ho_so_dia_chinh')
    .insert([{
      ma_ho_so: parcelData.maHoSo,
      chu_su_dung: parcelData.chuSuDung,
      so_to: parcelData.soTo,
      so_thua: parcelData.soThua,
      toa_do_vn2000: parcelData.toaDoVN2000,
      nguoi_tao: window.currentUserProfile ? window.currentUserProfile.id : null
    }])
    .select();

  if (error) {
    alert('Lỗi lưu dữ liệu: ' + error.message);
    return null;
  }
  return data[0];
}
