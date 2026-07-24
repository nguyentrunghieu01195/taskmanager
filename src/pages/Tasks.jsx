import { useState, useEffect, useContext, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import taskService from '../services/taskService';
import EditTaskModal from '../components/EditTaskModal';
import { LogOut, RefreshCw, Save, RotateCcw, Trash2 } from 'lucide-react';

const DRAFT_KEY_PREFIX = 'tasks_draft_';

const Tasks = () => {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editingTask, setEditingTask] = useState(null);
  const [hasDraft, setHasDraft] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState(null);
  const [saveSuccess, setSaveSuccess] = useState(false);
  
  const getDefaultDates = () => {
    const now = new Date();
    const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    
    const format = (date) => {
      const y = date.getFullYear();
      const m = String(date.getMonth() + 1).padStart(2, '0');
      const d = String(date.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    };
    
    return { start: format(firstDay), end: format(lastDay) };
  };

  const defaultDates = getDefaultDates();
  const [startDate, setStartDate] = useState(defaultDates.start);
  const [endDate, setEndDate] = useState(defaultDates.end);
  
  const { user, logout } = useContext(AuthContext);
  const navigate = useNavigate();

  const getDraftKey = () => `${DRAFT_KEY_PREFIX}${user?.user_id}`;

  // Kiểm tra bản lưu tạm khi user được xác định
  useEffect(() => {
    if (user?.user_id) {
      const draft = localStorage.getItem(getDraftKey());
      if (draft) {
        try {
          const parsed = JSON.parse(draft);
          setHasDraft(true);
          setDraftSavedAt(parsed.savedAt || null);
        } catch {
          localStorage.removeItem(getDraftKey());
        }
      }
    }
  }, [user]);

  const fetchTasks = async () => {
    setLoading(true);
    setError('');
    try {
      const params = {
        fields: ['task_name', 'task_weight', 'project_name', 'task_description'].join(','),
        filtering: {
          task_receiver: user?.user_id,
          nature_status: 'completed'
        }
      };

      // Add date filters if set
      if (startDate) {
        const startTimestamp = Math.floor(new Date(startDate).setHours(0, 0, 0, 0) / 1000);
        params['filtering[task_completed_date:between][0]'] = startTimestamp;
      }

      if (endDate) {
        const endTimestamp = Math.floor(new Date(endDate).setHours(23, 59, 59, 999) / 1000);
        params['filtering[task_completed_date:between][1]'] = endTimestamp;
      }

      const data = await taskService.getTasks(params);
      setTasks(data.data || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Có lỗi xảy ra khi lấy danh sách công việc');
    } finally {
      setLoading(false);
    }
  };

  const hasFetched = useRef(false);
  useEffect(() => {
    if (!hasFetched.current) {
      fetchTasks();
      hasFetched.current = true;
    }
  }, []);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  // Lưu tạm dữ liệu vào localStorage
  const saveDraft = () => {
    const now = new Date().toISOString();
    const draftData = {
      tasks,
      savedAt: now,
    };
    localStorage.setItem(getDraftKey(), JSON.stringify(draftData));
    setHasDraft(true);
    setDraftSavedAt(now);
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 2500);
  };

  // Khôi phục bản lưu tạm vào state hiện tại
  const restoreDraft = () => {
    const draft = localStorage.getItem(getDraftKey());
    if (!draft) return;
    try {
      const parsed = JSON.parse(draft);
      const draftTasks = parsed.tasks || [];

      // Gộp thay đổi từ bản nháp vào danh sách hiện tại dựa trên id
      setTasks(prev => {
        const draftMap = {};
        draftTasks.forEach(t => { draftMap[t.id] = t; });
        return prev.map(task =>
          draftMap[task.id]
            ? { ...task, task_name: draftMap[task.id].task_name, task_weight: draftMap[task.id].task_weight, task_description: draftMap[task.id].task_description }
            : task
        );
      });

      setHasDraft(false);
      setDraftSavedAt(null);
      localStorage.removeItem(getDraftKey());
    } catch {
      setError('Không thể khôi phục bản lưu tạm. Bản nháp có thể đã bị lỗi.');
    }
  };

  // Xóa bản lưu tạm
  const deleteDraft = () => {
    localStorage.removeItem(getDraftKey());
    setHasDraft(false);
    setDraftSavedAt(null);
  };

  const updateTask = async () => {
    setLoading(true);
    setError('');
    try {
      const results = await Promise.allSettled(
        tasks.map(task =>
          taskService.updateTask(task.id, {
            task_name: task.task_name,
            task_weight: task.task_weight,
            task_description: task.task_description,
          })
        )
      );

      const failedCount = results.filter(r => r.status === 'rejected').length;

      if (failedCount > 0) {
        // Giữ lại bản nháp để người dùng thử lại các mục lỗi
        setError(`Cập nhật thất bại ${failedCount}/${tasks.length} công việc. Các mục còn lại đã được lưu.`);
        alert(`Có ${failedCount} công việc cập nhật thất bại, vui lòng thử lại.`);
        return;
      }

      // Tự động xóa bản lưu tạm sau khi cập nhật thành công
      localStorage.removeItem(getDraftKey());
      setHasDraft(false);
      setDraftSavedAt(null);
      alert('Đã cập nhật thành công tất cả công việc!');
      await fetchTasks();
    } catch (err) {
      setError(err.response?.data?.message || 'Có lỗi xảy ra khi cập nhật hàng loạt công việc');
    } finally {
      setLoading(false);
    }
  };

  const formatDraftTime = (isoString) => {
    if (!isoString) return '';
    const d = new Date(isoString);
    return d.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
  };

  return (
    <div className="min-h-screen bg-slate-50 font-sans">
      <header className="bg-white shadow-sm border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex justify-between items-center">
          <h1 className="text-2xl font-bold text-slate-800 tracking-tight">Danh sách công việc</h1>
          <div className="flex items-center space-x-4">
            <span className="text-sm font-medium text-slate-600 hidden sm:inline-block">
              Xin chào, <span className="text-primary-600">{user?.name}</span>
            </span>
            <button 
              onClick={handleLogout}
              className="flex items-center text-sm font-medium text-slate-500 hover:text-red-600 transition-colors bg-slate-100 hover:bg-red-50 px-3 py-2 rounded-md"
            >
              <LogOut className="h-4 w-4 mr-2" />
              Đăng xuất
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 space-y-4 md:space-y-0">
          <div className="flex flex-wrap items-center gap-4 bg-white p-3 rounded-lg border border-slate-200 shadow-sm w-full md:w-auto">
            <div className="flex items-center space-x-2">
              <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Từ ngày:</label>
              <input 
                type="date" 
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="text-sm border border-slate-200 rounded px-2 py-1 focus:ring-1 focus:ring-primary-500 outline-none"
              />
            </div>
            <div className="flex items-center space-x-2">
              <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Đến ngày:</label>
              <input 
                type="date" 
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="text-sm border border-slate-200 rounded px-2 py-1 focus:ring-1 focus:ring-primary-500 outline-none"
              />
            </div>
            <button 
              onClick={fetchTasks}
              className="bg-blue-600 hover:bg-primary-700 text-white text-xs font-bold py-1.5 px-4 rounded transition-colors cursor-pointer"
            >
              Lọc
            </button>
          </div>

          <div className="flex items-center space-x-3 w-full md:w-auto justify-between md:justify-end">
            <h2 className="text-lg font-semibold text-slate-700">Công việc ({tasks.length})</h2>
            <button 
              onClick={fetchTasks}
              className="flex items-center text-sm font-medium text-primary-600 hover:text-primary-700 bg-primary-50 hover:bg-primary-100 px-3 py-2 rounded-md transition-colors cursor-pointer"
            >
              <RefreshCw className="h-4 w-4 mr-2" />
              Tải lại
            </button>
          </div>
        </div>

        {/* Banner lưu tạm */}
        {hasDraft && (
          <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-amber-50 border border-amber-300 rounded-lg shadow-sm">
            <div className="flex items-start gap-3">
              <span className="text-amber-500 mt-0.5">
                <Save className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm font-semibold text-amber-800">Phát hiện bản nháp lưu tạm chưa cập nhật lên hệ thống.</p>
                {draftSavedAt && (
                  <p className="text-xs text-amber-600 mt-0.5">Được lưu lúc: {formatDraftTime(draftSavedAt)}</p>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              <button
                onClick={restoreDraft}
                className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-amber-800 bg-amber-200 hover:bg-amber-300 rounded-md transition-colors cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Khôi phục
              </button>
              <button
                onClick={deleteDraft}
                className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md transition-colors cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Xóa bản nháp
              </button>
            </div>
          </div>
        )}

        {/* Thông báo lưu tạm thành công */}
        {saveSuccess && (
          <div className="mb-4 p-3 bg-green-50 border border-green-200 text-green-700 text-sm rounded-lg shadow-sm flex items-center gap-2">
            <Save className="h-4 w-4" />
            Đã lưu tạm thành công!
          </div>
        )}

        {error && (
          <div className="mb-6 p-4 bg-red-50 text-red-700 rounded-md shadow-sm border border-red-100">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex justify-center items-center h-64">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
          </div>
        ) : (
          <table className="min-w-full table-fixed divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                <th className="w-16 px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">STT</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Tên công việc</th>
                <th className="w-28 px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Khối lượng</th>
                <th className="w-56 px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Tên dự án</th>
                <th className="w-24 px-6 py-3 text-center text-xs font-medium text-slate-500 uppercase tracking-wider">Thao tác</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-slate-200">
              {tasks.map((task, index) => (
                <tr key={task.id}>
                  <td className="px-6 py-4 align-top">
                    <div className="text-sm font-medium text-slate-900">{index + 1}</div>
                  </td>
                  <td className="px-6 py-4 align-top">
                    <div className="text-sm font-medium text-slate-900 break-words">{task.task_name}</div>
                  </td>
                  <td className="px-6 py-4 align-top">
                    <div className="text-sm text-slate-500">{task.task_weight}</div>
                  </td>
                  <td className="px-6 py-4 align-top">
                    <div className="text-sm text-slate-500 break-words">{task.project_name}</div>
                  </td>
                  <td className="px-6 py-4 align-top text-center">
                    <button
                      onClick={() => setEditingTask(task)}
                      className="text-sm font-medium text-primary-600 hover:text-primary-900 cursor-pointer"
                    >
                      Sửa
                    </button>
                  </td>
                </tr>
              ))}
              {tasks.length === 0 && !error && (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center">
                    <p className="text-slate-500">Chưa có công việc nào.</p>
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot className="bg-slate-50">
              <tr>
                <td colSpan={5} className="px-6 py-4">
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div className="text-sm font-bold text-slate-800">
                      Tổng khối lượng: {tasks.reduce((total, task) => total + (parseFloat(task.task_weight) || 0), 0)}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={saveDraft}
                        className="flex items-center gap-1.5 px-5 py-2 bg-amber-400 hover:bg-amber-500 text-white font-semibold rounded-md shadow-sm transition-colors cursor-pointer text-sm"
                      >
                        <Save className="h-4 w-4" />
                        Lưu tạm
                      </button>
                      <button
                        onClick={updateTask}
                        className="px-6 py-2 bg-blue-500 hover:bg-primary-700 text-white font-semibold rounded-md shadow-sm transition-colors cursor-pointer"
                      >
                        Cập nhật
                      </button>
                    </div>
                  </div>
                </td>
              </tr>
            </tfoot>
          </table>
        )}
      </main>

      {editingTask && (
        <EditTaskModal 
          task={editingTask} 
          onClose={() => setEditingTask(null)} 
          onSave={(id, data) => {
            let newTasks = [...tasks];
            let index = newTasks.findIndex(task => task.id === id);
            newTasks[index] = {...newTasks[index], ...data};
            setTasks(newTasks);
            setEditingTask(null)
          }} 
        />
      )}
    </div>
  );
};

export default Tasks;
