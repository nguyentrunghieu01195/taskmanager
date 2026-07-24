/* eslint-disable react-hooks/set-state-in-effect */
import { useState, useEffect } from 'react';
import { X, Save } from 'lucide-react';

const WEIGHT_TO_LEVEL = { 1: '0', 8: '1', 16: '2', 32: '3', 48: '4', 80: '5' };
const LEVEL_TO_WEIGHT = { '0': 1, '1': 8, '2': 16, '3': 32, '4': 48, '5': 80 };
const getLevelFromWeight = (weight) => WEIGHT_TO_LEVEL[Number(weight)] ?? '';

// Render CRM rich-text safely: strip scripts, inline event handlers, dangerous
// URLs and embeds. Dependency-free (uses the browser's DOMParser) so it does
// not require touching the lockfiles / adding a package.
const sanitizeHtml = (html) => {
  if (!html || typeof window === 'undefined' || !window.DOMParser) return '';
  const doc = new DOMParser().parseFromString(String(html), 'text/html');
  doc.querySelectorAll('script, style, iframe, object, embed, link, meta, form, base, svg').forEach((el) => el.remove());
  doc.querySelectorAll('*').forEach((el) => {
    [...el.attributes].forEach((attr) => {
      const name = attr.name.toLowerCase();
      const value = (attr.value || '').replace(/\s+/g, '').toLowerCase();
      if (name.startsWith('on')) el.removeAttribute(attr.name);
      else if ((name === 'href' || name === 'src' || name === 'xlink:href') &&
               (value.startsWith('javascript:') || value.startsWith('data:text/html'))) el.removeAttribute(attr.name);
      else if (name === 'style' && value.includes('expression(')) el.removeAttribute(attr.name);
      else if (name === 'srcdoc' || name === 'formaction') el.removeAttribute(attr.name);
    });
  });
  return doc.body.innerHTML;
};

const EditTaskModal = ({ task, onClose, onSave }) => {
  const [formData, setFormData] = useState({
    task_name: '',
    task_weight: '',
    task_description: '',
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [level, setLevel] = useState(() => getLevelFromWeight(task.task_weight));

  useEffect(() => {
    if (task) {
      setFormData({
        task_name: task.task_name || '',
        task_weight: task.task_weight || '',
        task_description: task.task_description || '',
      });

      setLevel(getLevelFromWeight(task.task_weight));
    }
  }, [task]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    await onSave(task.id, formData);
    setIsSubmitting(false);
  };

  const handleChangeLevel = (e) => {
    const value = e.target.value;
    setLevel(value);
    
    if (value !== "") {
      // Xóa [Lx] cũ nếu có ở đầu hoặc cuối tên
      let cleanName = formData.task_name.replace(/\[L\d\]\s*/g, '').trim();
      
      setFormData(prev => ({
        ...prev,
        task_name: `[L${value}] ${cleanName}`,
        task_weight: LEVEL_TO_WEIGHT[value] || prev.task_weight
      }));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto overflow-x-hidden bg-slate-900/50 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="relative w-full max-w-lg bg-white rounded-2xl shadow-2xl">
        <div className="flex items-center justify-between p-5 border-b border-slate-100">
          <h3 className="text-xl font-bold text-slate-800">
            Cập nhật công việc
          </h3>
          <button 
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 hover:bg-slate-100 p-2 rounded-full transition-colors"
          >
            <X className="w-5 h-5 cursor-pointer" />
          </button>
        </div>
        
        <form onSubmit={handleSubmit} className="p-6">
          <div className="space-y-5">
            <div>
              <label htmlFor="task_name" className="block text-sm font-semibold text-slate-700 mb-1">
                Tên công việc
              </label>
              <input
                type="text"
                id="task_name"
                name="task_name"
                value={formData.task_name}
                onChange={handleChange}
                className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none transition-all"
                required
              />
            </div>
            <div>
              <label htmlFor="task_weight" className="block text-sm font-semibold text-slate-700 mb-1">
                Khối lượng công việc
              </label>
              <input
                type="number"
                id="task_weight"
                name="task_weight"
                value={formData.task_weight}
                onChange={handleChange}
                className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none transition-all"
                required
              />
            </div>
            <div>
              <label htmlFor="task_level" className="block text-sm font-semibold text-slate-700 mb-1">
                Level
              </label>
              <select value={level} onChange={handleChangeLevel} name="task_level" id="task_level">
                <option value="">Chọn Level</option>
                <option value="0">Level 0</option>
                <option value="1">Level 1</option>
                <option value="2">Level 2</option>
                <option value="3">Level 3</option>
                <option value="4">Level 4</option>
                <option value="5">Level 5</option>
              </select>
            </div>
            
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Nội dung công việc
              </label>
              <div
                className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg max-h-64 overflow-auto text-sm text-slate-700 leading-relaxed break-words"
                dangerouslySetInnerHTML={{ __html: sanitizeHtml(formData.task_description) }}
              />
              {!formData.task_description && (
                <p className="mt-1 text-xs text-slate-400 italic">(Không có nội dung)</p>
              )}
            </div>
          </div>
          
          <div className="mt-8 flex justify-end space-x-3">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center px-5 py-2.5 text-sm font-medium text-white bg-blue-500 rounded-lg hover:bg-primary-700 focus:ring-4 focus:ring-primary-300 transition-colors disabled:opacity-70  cursor-pointer"
            >
              <Save className="w-4 h-4 mr-2" />
              {isSubmitting ? 'Đang lưu...' : 'Lưu thay đổi'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default EditTaskModal;
