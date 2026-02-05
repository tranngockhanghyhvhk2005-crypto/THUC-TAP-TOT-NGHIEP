import { useRef, useEffect } from 'react';
import { useChat } from '../../hooks/useChat';
import { MessageItem } from '../MessageItem/MessageItem';
import { ChatInput } from '../ChatInput/ChatInput';
import { AssistantAvatar } from '../AssistantAvatar/AssistantAvatar';
import { useTextToSpeech } from '../../hooks/useTextToSpeech';
import logo from '../../assets/logo/icon.png';
import styles from './ChatWindow.module.css';

export const ChatWindow = () => {
  const { messages, loading } = useChat();
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const lastSpokenKeyRef = useRef<string | null>(null);
  const speakTimerRef = useRef<number | null>(null);
  const { isSupported: ttsSupported, isSpeaking, speak } = useTextToSpeech('vi-VN');

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // TTS cho message assistant mới
  useEffect(() => {
    if (!ttsSupported || messages.length === 0) return;
    if (loading) return; // đợi AI trả lời xong (typewriter/stream) rồi mới đọc

    const last = messages[messages.length - 1];
    if (!last || last.role !== 'assistant') return;
    const content = last.content.trim();
    if (!content) return;

    const id = last.id || last.timestamp || String(messages.length);
    const key = `${id}:${content.length}`;

    // Debounce: chờ nội dung ổn định 600ms rồi mới đọc (tránh đọc đoạn dở)
    if (speakTimerRef.current) {
      window.clearTimeout(speakTimerRef.current);
    }

    speakTimerRef.current = window.setTimeout(() => {
      if (lastSpokenKeyRef.current === key) return;
      lastSpokenKeyRef.current = key;
      speak(content);
    }, 600);

    return () => {
      if (speakTimerRef.current) {
        window.clearTimeout(speakTimerRef.current);
        speakTimerRef.current = null;
      }
    };
  }, [loading, messages, speak, ttsSupported]);

  return (
    <div className={styles.chatWindow}>
      <div className={styles.messagesContainer}>
        {messages.length === 0 ? (
          <div className={styles.emptyState}>
            <img src={logo} alt="ChatSF Logo" className={styles.emptyLogo} />
            <h2>Chào mừng đến với ChatSF</h2>
            <p>Bắt đầu cuộc trò chuyện bằng cách nhập tin nhắn bên dưới</p>
          </div>
        ) : (
          <div className={styles.messageList}>
            {messages.map((msg, idx) => (
              <MessageItem key={msg.id || msg.timestamp || idx} message={msg} />
            ))}
            {loading && (
              <div className={styles.loadingMessage}>
                <div className={styles.message}>
                  <div className={styles.avatar}>
                    <img src={logo} alt="ChatSF" className={styles.avatarImage} />
                  </div>
                  <div className={styles.content}>
                    <div className={styles.loadingText}>
                      <span>ChatSF đang suy nghĩ</span>
                      <span className={styles.loadingDots}>
                        <span className={styles.loadingDot}>.</span>
                        <span className={styles.loadingDot}>.</span>
                        <span className={styles.loadingDot}>.</span>
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}
            <div className={styles.avatarDock}>
              <AssistantAvatar speaking={isSpeaking || loading} />
            </div>
            <div ref={messagesEndRef} />
          </div>
        )}
      </div>
      <ChatInput />
    </div>
  );
};
