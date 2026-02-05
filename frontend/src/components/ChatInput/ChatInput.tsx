import type { KeyboardEvent } from 'react';
import { useEffect, useRef, useState } from 'react';

import { FaArrowUp, FaMicrophone } from 'react-icons/fa';
import { FiCheck } from 'react-icons/fi';
import { IoClose } from 'react-icons/io5';
import { MdAttachFile, MdClose, MdImage, MdInsertDriveFile, MdTableChart } from 'react-icons/md';
import { useChat } from '../../hooks/useChat';
import { useSpeechToText } from '../../hooks/useSpeechToText';
import { api } from '../../services/api';
import styles from './ChatInput.module.css';

type UiFile = {
  file: File;
  previewUrl?: string;
};

function fileKey(file: File): string {
  return `${file.name}-${file.size}-${file.lastModified}`;
}

function fileKind(file: File): 'image' | 'sheet' | 'doc' | 'file' {
  const name = file.name.toLowerCase();
  if (file.type.startsWith('image/')) return 'image';
  if (/\.(xlsx|xls|csv)$/.test(name)) return 'sheet';
  if (/\.(pdf|doc|docx|txt|md|json|xml)$/.test(name)) return 'doc';
  return 'file';
}

function fileLabel(file: File): string {
  const kind = fileKind(file);
  if (kind === 'image') return 'Hình ảnh';
  if (kind === 'sheet') return 'Bảng tính';
  if (kind === 'doc') return 'Tài liệu';
  return 'Tệp';
}

export const ChatInput = () => {
  const [input, setInput] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [files, setFiles] = useState<UiFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const { sendMessage, loading } = useChat();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewUrlsRef = useRef<Set<string>>(new Set());
  const inputBeforeVoiceRef = useRef<string>('');

  useEffect(() => {
    return () => {
      // cleanup preview URLs
      previewUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      previewUrlsRef.current.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = async (overrideText?: string) => {
    const raw = (overrideText ?? input).trim();
    if (!raw || loading) return;
    const message = raw;

    let fileIds: string[] = [];
    if (files.length > 0) {
      setUploading(true);
      try {
        const fd = new FormData();
        files.forEach((f) => fd.append('files', f.file));
        const out = await api.postForm<{ files: { id: string }[] }>('/chat/upload', fd);
        fileIds = out.files.map((x) => x.id);
      } catch (e) {
        // nếu upload fail thì vẫn cho gửi text
        console.error('Upload file lỗi:', e);
      } finally {
        setUploading(false);
      }
    }

    setInput('');
    setFiles((prev) => {
      prev.forEach((f) => {
        if (f.previewUrl) {
          URL.revokeObjectURL(f.previewUrl);
          previewUrlsRef.current.delete(f.previewUrl);
        }
      });
      return [];
    });
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    const attachmentHint =
      files.length > 0
        ? `\n\n[Tệp đính kèm: ${files.map((f) => f.file.name).join(', ')}]`
        : '';
    await sendMessage(`${message}${attachmentHint}`, fileIds);
  };

  const {
    isSupported,
    isListening,
    transcript,
    start,
    finalize,
    cancel,
  } = useSpeechToText({
    lang: 'vi-VN',
    disabled: loading || uploading,
    onFinal: async (text) => {
      // Đổ text vào input để user thấy, rồi tự gửi
      setInput(text);
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
      await handleSubmit(text);
    },
  });

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(
        textareaRef.current.scrollHeight,
        120
      )}px`;
    }
  };

  // Keep showing transcript while listening (disabled input)
  useEffect(() => {
    if (!isListening) return;
    setInput(transcript);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 120)}px`;
    }
  }, [isListening, transcript]);

  return (
    <div className={styles.chatInput}>
      {files.length > 0 && (
        <div className={styles.attachments}>
          {files.map((f) => {
            const kind = fileKind(f.file);
            const Icon =
              kind === 'image'
                ? MdImage
                : kind === 'sheet'
                  ? MdTableChart
                  : kind === 'doc'
                    ? MdInsertDriveFile
                    : MdInsertDriveFile;
            return (
              <div key={`${f.file.name}-${f.file.lastModified}`} className={styles.fileCard}>
                {kind === 'image' && f.previewUrl ? (
                  <img src={f.previewUrl} alt={f.file.name} className={styles.thumb} />
                ) : (
                  <div className={styles.fileIcon}>
                    <Icon size={22} />
                  </div>
                )}
                <div className={styles.fileMeta}>
                  <div className={styles.fileName} title={f.file.name}>
                    {f.file.name}
                  </div>
                  <div className={styles.fileType}>{fileLabel(f.file)}</div>
                </div>
                <button
                  type="button"
                  className={styles.fileRemove}
                  aria-label="Xóa tệp"
                  onClick={() => {
                    if (f.previewUrl) {
                      URL.revokeObjectURL(f.previewUrl);
                      previewUrlsRef.current.delete(f.previewUrl);
                    }
                    setFiles((prev) => prev.filter((x) => fileKey(x.file) !== fileKey(f.file)));
                  }}
                >
                  <MdClose size={16} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      <div className={styles.inputWrapper}>
        <textarea
          ref={textareaRef}
          value={input}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          placeholder={
            isListening
              ? 'Đang nghe… hãy nói rõ ràng'
              : 'Nhập tin nhắn của bạn... (Enter để gửi, Shift+Enter để xuống dòng)'
          }
          className={`${styles.textarea} ${isListening ? styles.textareaListening : ''}`}
          rows={1}
          disabled={loading || isListening}
        />

        {isListening && (
          <div className={styles.listeningBadge} aria-live="polite">
            Đang nghe…
          </div>
        )}

        <button
          type="button"
          className={styles.plusButton}
          onClick={() => setMenuOpen((v) => !v)}
          aria-label="Thêm ảnh và tệp"
          disabled={loading || uploading || isListening}
        >
          +
        </button>

        {menuOpen && (
          <div className={styles.plusMenu}>
            <button
              type="button"
              className={styles.menuItem}
              onClick={() => {
                setMenuOpen(false);
                fileInputRef.current?.click();
              }}
            >
              <MdAttachFile size={18} />
              <span>Thêm ảnh và tệp</span>
            </button>
          </div>
        )}
        <input
          ref={fileInputRef}
          type="file"
          className={styles.hiddenFile}
          multiple
          onChange={(e) => {
            const list = Array.from(e.target.files || []).map((file) => {
              const kind = fileKind(file);
              const previewUrl = kind === 'image' ? URL.createObjectURL(file) : undefined;
              if (previewUrl) previewUrlsRef.current.add(previewUrl);
              return { file, previewUrl };
            });
            setFiles((prev) => {
              const existing = new Set(prev.map((x) => fileKey(x.file)));
              const merged: UiFile[] = [...prev];
              for (const next of list) {
                const key = fileKey(next.file);
                if (existing.has(key)) {
                  if (next.previewUrl) {
                    URL.revokeObjectURL(next.previewUrl);
                    previewUrlsRef.current.delete(next.previewUrl);
                  }
                  continue;
                }
                existing.add(key);
                merged.push(next);
              }
              return merged;
            });
            e.target.value = '';
          }}
        />

        {!isListening ? (
          <button
            type="button"
            className={styles.micButton}
            onClick={() => {
              inputBeforeVoiceRef.current = input;
              start();
            }}
            aria-label="Nói để gửi"
            title={isSupported ? 'Bấm để nói' : 'Trình duyệt chưa hỗ trợ giọng nói'}
            disabled={!isSupported || loading || uploading}
          >
            <FaMicrophone size={18} />
          </button>
        ) : (
          <>
            <button
              type="button"
              className={`${styles.micButton} ${styles.micDanger}`}
              onClick={() => {
                cancel();
                setInput(inputBeforeVoiceRef.current);
              }}
              aria-label="Dừng nói"
              title="Dừng nói"
              disabled={loading || uploading}
            >
              <IoClose size={18} />
            </button>
            <button
              type="button"
              className={`${styles.micButton} ${styles.micConfirm}`}
              onClick={finalize}
              aria-label="Gửi ngay"
              title="Gửi ngay"
              disabled={loading || uploading || !input.trim()}
            >
              <FiCheck size={18} />
            </button>
          </>
        )}

        <button
          onClick={() => handleSubmit()}
          disabled={!input.trim() || loading || uploading}
          className={styles.sendButton}
          aria-label="Gửi"
          >
          <FaArrowUp size={18} />
        </button>
      </div>
    </div>
  );
};
