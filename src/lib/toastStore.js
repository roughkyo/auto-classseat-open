import { create } from 'zustand';

// 토스트 상태 저장소. 컴포넌트 밖에서도 toast.success() 등으로 호출할 수 있다.
let nextId = 1;

export const useToastStore = create((set) => ({
    toasts: [],
    push: (type, message) => {
        const id = nextId++;
        set((state) => ({ toasts: [...state.toasts, { id, type, message: String(message ?? '') }].slice(-5) }));
        return id;
    },
    dismiss: (id) => set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
}));

const push = (type) => (message) => useToastStore.getState().push(type, message);

export const toast = {
    success: push('success'),
    error: push('error'),
    info: push('info'),
    warning: push('warning'),
};
