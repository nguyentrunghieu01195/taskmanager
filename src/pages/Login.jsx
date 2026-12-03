import { useState, useContext, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import authService from '../services/authService';
import { ArrowLeft, Lock, RefreshCw, ShieldCheck, User } from 'lucide-react';

const OTP_LENGTH = 6;
const OTP_RESEND_SECONDS = 60;

const INITIAL_2FA_STATE = {
  use_tfa: false,
  email: '',
  method: 'email',
  temp_token: '',
};

const createEmptyOtp = () => Array(OTP_LENGTH).fill('');

const getErrorMessage = (err, fallbackMessage) => {
  const data = err?.response?.data;
  if (data?.message) return data.message;
  if (data?.errors && typeof data.errors === 'object') {
    const firstError = Object.values(data.errors).find((value) => typeof value === 'string' && value);
    if (firstError) return firstError;
  }
  return fallbackMessage;
};

const Login = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const [info2FA, setInfo2FA] = useState(INITIAL_2FA_STATE);
  const [otp, setOtp] = useState(createEmptyOtp);
  const [countdown, setCountdown] = useState(0);
  const otpInputRefs = useRef([]);

  const { login } = useContext(AuthContext);
  const navigate = useNavigate();

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setInterval(() => {
      setCountdown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [countdown]);

  useEffect(() => {
    if (info2FA.use_tfa) {
      otpInputRefs.current[0]?.focus();
    }
  }, [info2FA.use_tfa]);

  const completeAuthentication = (response) => {
    login(response, {
      accessToken: response.access_token,
      refreshToken: response.token,
    });
    navigate('/update_task');
  };

  const resetTwoFactor = () => {
    setInfo2FA(INITIAL_2FA_STATE);
    setOtp(createEmptyOtp());
    setCountdown(0);
    setInfoMessage('');
  };

  const handleLogin = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (loading) return;

    setError('');
    setInfoMessage('');
    setLoading(true);

    try {
      const response = await authService.login(username, password);
      if (response?.access_token && response?.token) {
        completeAuthentication(response);
      } else if (response?.use_tfa) {
        setInfo2FA({
          use_tfa: true,
          email: response.email || '',
          method: response.method || 'email',
          temp_token: response.temp_token || '',
        });
        setOtp(createEmptyOtp());
        setCountdown(OTP_RESEND_SECONDS);
      } else {
        setError('Phản hồi đăng nhập không hợp lệ');
      }
    } catch (err) {
      setError(getErrorMessage(err, 'Đăng nhập thất bại'));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e, otpOverride) => {
    if (e && e.preventDefault) e.preventDefault();
    if (loading) return;

    const code = (otpOverride || otp).join('').trim();
    if (code.length < OTP_LENGTH) {
      setError(`Vui lòng nhập đủ ${OTP_LENGTH} chữ số OTP`);
      return;
    }

    setError('');
    setInfoMessage('');
    setLoading(true);

    try {
      const response = await authService.verifyOtp2FA({
        method: info2FA.method,
        temp_token: info2FA.temp_token,
        verification_code: code,
      });

      if (response?.access_token && response?.token) {
        completeAuthentication(response);
      } else {
        setError('Xác thực OTP không trả về token đăng nhập');
      }
    } catch (err) {
      const responseData = err?.response?.data;
      const message = getErrorMessage(err, 'Mã OTP không chính xác hoặc đã hết hạn');

      if (responseData?.is_lock) {
        resetTwoFactor();
        setError(message || 'Tài khoản tạm thời bị khóa do nhập sai OTP quá nhiều lần');
      } else if (responseData?.is_expired) {
        setOtp(createEmptyOtp());
        setError(message);
        otpInputRefs.current[0]?.focus();
      } else {
        setError(message);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (countdown > 0 || loading) return;

    setError('');
    setInfoMessage('');
    setLoading(true);

    try {
      const response = await authService.sendOtp2FA({
        method: info2FA.method,
        temp_token: info2FA.temp_token,
      });
      setInfoMessage(response?.message || 'Đã gửi lại mã OTP');
      setCountdown(OTP_RESEND_SECONDS);
      setOtp(createEmptyOtp());
      otpInputRefs.current[0]?.focus();
    } catch (err) {
      setError(getErrorMessage(err, 'Không thể gửi lại mã OTP'));
    } finally {
      setLoading(false);
    }
  };

  const handleOtpChange = (index, value) => {
    const digits = value.replace(/\D/g, '');
    if (!digits) {
      const nextOtp = [...otp];
      nextOtp[index] = '';
      setOtp(nextOtp);
      return;
    }

    const nextOtp = [...otp];
    const chars = digits.slice(0, OTP_LENGTH - index).split('');
    chars.forEach((char, offset) => {
      nextOtp[index + offset] = char;
    });
    setOtp(nextOtp);
    setError('');

    const nextIndex = Math.min(index + chars.length, OTP_LENGTH - 1);
    otpInputRefs.current[nextIndex]?.focus();

    if (nextOtp.every((digit) => digit !== '')) {
      handleVerifyOtp(null, nextOtp);
    }
  };

  const handleOtpKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !otp[index] && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < OTP_LENGTH - 1) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpPaste = (e) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, OTP_LENGTH);
    if (!pasted) return;

    const nextOtp = createEmptyOtp();
    pasted.split('').forEach((char, idx) => {
      nextOtp[idx] = char;
    });
    setOtp(nextOtp);
    setError('');

    const focusIndex = Math.min(pasted.length, OTP_LENGTH - 1);
    otpInputRefs.current[focusIndex]?.focus();

    if (pasted.length === OTP_LENGTH) {
      handleVerifyOtp(null, nextOtp);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-primary-50 to-primary-100 p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-xl overflow-hidden">
        <div className="p-8">
          {!info2FA.use_tfa ? (
            <>
              <div className="text-center mb-8">
                <h1 className="text-3xl font-bold text-slate-800 mb-2">Đăng Nhập</h1>
                <p className="text-slate-500">Quản lý công việc của bạn hiệu quả hơn</p>
              </div>

              {error && (
                <div className="mb-6 p-4 bg-red-50 border-l-4 border-red-500 text-red-700 rounded text-sm">
                  {error}
                </div>
              )}

              <form onSubmit={handleLogin}>
                <div className="mb-5">
                  <label className="block text-sm font-medium text-slate-700 mb-2">Tài khoản</label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <User className="h-5 w-5 text-slate-400" />
                    </div>
                    <input
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className="w-full pl-10 pr-4 py-3 border border-slate-200 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-colors bg-slate-50 outline-none"
                      placeholder="Nhập tài khoản"
                      required
                    />
                  </div>
                </div>

                <div className="mb-6">
                  <label className="block text-sm font-medium text-slate-700 mb-2">Mật khẩu</label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <Lock className="h-5 w-5 text-slate-400" />
                    </div>
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full pl-10 pr-4 py-3 border border-slate-200 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-colors bg-slate-50 outline-none"
                      placeholder="••••••••"
                      required
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-green-600 hover:bg-green-700 text-white font-semibold py-3 px-4 rounded-lg transition-colors flex items-center justify-center disabled:opacity-70 disabled:cursor-not-allowed"
                >
                  {loading ? 'Đang xử lý...' : 'Đăng Nhập'}
                </button>
              </form>
            </>
          ) : (
            <>
              <div className="text-center mb-6">
                <div className="mx-auto mb-3 w-12 h-12 rounded-full bg-green-50 flex items-center justify-center">
                  <ShieldCheck className="h-6 w-6 text-green-600" />
                </div>
                <h1 className="text-2xl font-bold text-slate-800 mb-2">Xác Minh Tài Khoản</h1>
                <p className="text-sm text-slate-500">
                  {info2FA.email ? (
                    <>
                      Vui lòng nhập mã OTP 6 chữ số đã gửi đến email{' '}
                      <span className="font-semibold text-slate-700">{info2FA.email}</span> để hoàn tất đăng nhập.
                    </>
                  ) : (
                    'Vui lòng nhập mã OTP 6 chữ số để hoàn tất đăng nhập.'
                  )}
                </p>
              </div>

              {error && (
                <div className="mb-5 p-4 bg-red-50 border-l-4 border-red-500 text-red-700 rounded text-sm">
                  {error}
                </div>
              )}

              {infoMessage && (
                <div className="mb-5 p-4 bg-green-50 border-l-4 border-green-500 text-green-700 rounded text-sm">
                  {infoMessage}
                </div>
              )}

              <form onSubmit={handleVerifyOtp}>
                <div className="flex justify-between gap-2 mb-6" onPaste={handleOtpPaste}>
                  {otp.map((digit, index) => (
                    <input
                      key={index}
                      ref={(el) => {
                        otpInputRefs.current[index] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      autoComplete={index === 0 ? 'one-time-code' : 'off'}
                      maxLength={OTP_LENGTH}
                      value={digit}
                      onChange={(e) => handleOtpChange(index, e.target.value)}
                      onKeyDown={(e) => handleOtpKeyDown(index, e)}
                      disabled={loading}
                      aria-label={`OTP chữ số ${index + 1}`}
                      className="w-12 h-12 text-center text-xl font-bold border border-slate-200 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-green-500 transition-colors bg-slate-50 outline-none"
                    />
                  ))}
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-green-600 hover:bg-green-700 text-white font-semibold py-3 px-4 rounded-lg transition-colors flex items-center justify-center disabled:opacity-70 disabled:cursor-not-allowed"
                >
                  {loading ? 'Đang xác thực...' : 'Xác nhận'}
                </button>
              </form>

              <div className="mt-5 flex items-center justify-between text-sm">
                <button
                  type="button"
                  onClick={() => {
                    resetTwoFactor();
                    setError('');
                  }}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 text-slate-500 hover:text-slate-700 transition-colors disabled:opacity-50"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Quay lại đăng nhập
                </button>

                <button
                  type="button"
                  onClick={handleResendOtp}
                  disabled={countdown > 0 || loading}
                  className="inline-flex items-center gap-1.5 text-green-600 hover:text-green-700 font-medium transition-colors disabled:text-slate-400 disabled:cursor-not-allowed"
                >
                  <RefreshCw className="h-4 w-4" />
                  Gửi lại mã{countdown > 0 ? ` (${countdown}s)` : ''}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default Login;
