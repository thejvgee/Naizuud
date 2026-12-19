-- OTP: ашигласан кодыг устгахын оронд тэмдэглэнэ (өдрийн хязгаар зөв тоологдоно), IP-ээр хязгаарлана
alter table otp_requests add column if not exists used_at timestamptz;
alter table otp_requests add column if not exists ip text;
create index if not exists otp_requests_ip_idx on otp_requests (ip, created_at);
