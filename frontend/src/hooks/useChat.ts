import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../services/api';
import type { Message, ChatHistory } from '../utils/types';

type ChatContextValue = {
  messages: Message[];
  loading: boolean;
  history: ChatHistory[];
  selectedHistoryId: string | null;
  sendMessage: (content: string, fileIds?: string[]) => Promise<void>;
  loadHistorySession: (historyId: string) => Promise<void>;
  clearHistory: () => Promise<void>;
  startNewChat: () => void;
  renameHistory: (id: string, title: string) => Promise<void>;
  togglePinHistory: (id: string, pinned: boolean) => Promise<void>;
  deleteHistory: (id: string) => Promise<void>;
};

const ChatContext = createContext<ChatContextValue | null>(null);

function useChatState(): ChatContextValue {
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<ChatHistory[]>([]);
  const [selectedHistoryId, setSelectedHistoryId] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    loadHistory();
  }, []);

  const loadHistory = async () => {
    try {
      const data = await api.get<ChatHistory[]>('/history/list');
      // Đảm bảo pinned được parse đúng (có thể là boolean hoặc undefined)
      const normalizedData = data.map((h) => ({
        ...h,
        pinned: h.pinned === true,
        updatedAt: h.updatedAt || h.createdAt
      }));
      setHistory(normalizedData);
    } catch (error) {
      console.error('Lỗi tải lịch sử:', error);
    }
  };

  const loadHistorySession = async (historyId: string) => {
    try {
      const data = await api.get<ChatHistory>(`/history/${historyId}`);
      setMessages(data.messages || []);
      setSelectedHistoryId(historyId);
    } catch (error) {
      console.error('Lỗi tải phiên chat:', error);
    }
  };

  const sendMessage = useCallback(async (content: string, fileIds: string[] = []) => {
    if (!content.trim() || loading) return;

    const userMessage: Message = {
      id: crypto.randomUUID(),
      role: 'user',
      content: content.trim(),
      timestamp: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setLoading(true);

    // Hủy request trước nếu có
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    abortControllerRef.current = new AbortController();

    // Lấy selectedHistoryId hiện tại để đảm bảo luôn dùng giá trị mới nhất
    const currentHistoryId = selectedHistoryId;

    try {
      const response = await api.post<{ response: string; historyId?: string }>(
        '/chat/query',
        { message: content.trim(), historyId: currentHistoryId || undefined, fileIds },
        { signal: abortControllerRef.current.signal }
      );

      const aiId = crypto.randomUUID();
      const full = response.response || '';
      const aiMessage: Message = {
        id: aiId,
        role: 'assistant',
        content: '',
        timestamp: new Date().toISOString(),
      };

      setMessages((prev) => [...prev, aiMessage]);

      // Hiệu ứng "stream" kiểu ChatGPT (giả lập)
      const speedMs = 10;
      let i = 0;
      const timer = window.setInterval(() => {
        i += 2;
        const next = full.slice(0, i);
        setMessages((prev) =>
          prev.map((m) => (m.id === aiId ? { ...m, content: next } : m))
        );
        if (i >= full.length) {
          window.clearInterval(timer);
        }
      }, speedMs);

      // Cập nhật historyId khi tạo mới
      if (response.historyId && response.historyId !== currentHistoryId) {
        setSelectedHistoryId(response.historyId);
      }
      // Tải lại lịch sử sau khi gửi tin nhắn
      await loadHistory();
    } catch (error: any) {
      if (error.name === 'AbortError') {
        return;
      }
      console.error('Lỗi gửi tin nhắn:', error);
      const errorMessage: Message = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: 'Xin lỗi, đã xảy ra lỗi. Vui lòng thử lại.',
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setLoading(false);
      abortControllerRef.current = null;
    }
  }, [loading, selectedHistoryId]);

  const clearHistory = async () => {
    try {
      await api.delete('/history/clear');
      setHistory([]);
      setMessages([]);
      setSelectedHistoryId(null);
    } catch (error) {
      console.error('Lỗi xóa lịch sử:', error);
    }
  };

  const startNewChat = () => {
    setMessages([]);
    setSelectedHistoryId(null);
  };

  const renameHistory = async (id: string, title: string) => {
    try {
      await api.patch(`/history/${id}`, { title });
      await loadHistory();
    } catch (error) {
      console.error('Lỗi đổi tên đoạn chat:', error);
    }
  };

  const togglePinHistory = async (id: string, pinned: boolean) => {
    try {
      // Optimistically update local state first
      setHistory((prev) =>
        prev.map((h) => (h.id === id ? { ...h, pinned: pinned === true } : h))
      );
      // Then update on server
      await api.patch(`/history/${id}`, { pinned });
      // Reload to ensure consistency with server
      await loadHistory();
    } catch (error) {
      console.error('Lỗi ghim đoạn chat:', error);
      // Reload on error to revert optimistic update
      await loadHistory();
    }
  };

  const deleteHistory = async (id: string) => {
    try {
      await api.delete(`/history/${id}`);
      await loadHistory();
      setMessages([]);
      setSelectedHistoryId(null);
    } catch (error) {
      console.error('Lỗi xóa đoạn chat:', error);
    }
  };

  return {
    messages,
    loading,
    history,
    selectedHistoryId,
    sendMessage,
    loadHistorySession,
    clearHistory,
    startNewChat,
    renameHistory,
    togglePinHistory,
    deleteHistory,
  };
}

export const ChatProvider = ({ children }: { children: React.ReactNode }) => {
  const value = useChatState();
  const memoValue = useMemo(() => value, [value.messages, value.loading, value.history, value.selectedHistoryId]);
  return createElement(ChatContext.Provider, { value: memoValue }, children);
};

export const useChat = () => {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error('useChat phải được dùng bên trong <ChatProvider>.');
  return ctx;
};
