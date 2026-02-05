import { useMemo } from 'react';
import logo from '../../assets/logo/icon.png';
import { useAuth } from '../../hooks/useAuth';
import type { Message } from '../../utils/types';
import styles from './MessageItem.module.css';

interface MessageItemProps {
  message: Message;
}

// Convert URLs in text to clickable links
function renderTextWithLinks(text: string): React.ReactNode[] {
  const urlRegex = /(https?:\/\/[^\s]+)/gi;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match;

  while ((match = urlRegex.exec(text)) !== null) {
    // Add text before the URL
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }

    // Add the URL as a clickable link
    const url = match[0];
    parts.push(
      <a
        key={match.index}
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className={styles.link}
        onClick={(e) => e.stopPropagation()}
      >
        {url}
      </a>
    );

    lastIndex = match.index + match[0].length;
  }

  // Add remaining text after the last URL
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  // If no URLs found, return the original text
  if (parts.length === 0) {
    return [text];
  }

  return parts;
}

export const MessageItem = ({ message }: MessageItemProps) => {
  const isUser = message.role === 'user';
  const { user } = useAuth();

  const displayName =
    [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() ||
    user?.email?.split('@')[0] ||
    'User';
  const initial = displayName.slice(0, 1).toUpperCase();

  // Render content with clickable links
  const contentWithLinks = useMemo(
    () => renderTextWithLinks(message.content),
    [message.content]
  );

  return (
    <div className={`${styles.messageWrapper} ${isUser ? styles.user : styles.assistant}`}>
      <div className={styles.message}>
        <div className={styles.avatar}>
          {isUser ? (
            <span className={styles.userInitial} title={displayName}>
              {initial}
            </span>
          ) : (
            <img src={logo} alt="ChatSF" className={styles.avatarImage} />
          )}
        </div>
        <div className={styles.content}>
          <div className={styles.text}>{contentWithLinks}</div>
          {message.timestamp && (
            <div className={styles.timestamp}>
              {new Date(message.timestamp).toLocaleTimeString('vi-VN', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

