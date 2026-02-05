import logo from '../../assets/logo/icon.png';
import styles from './AssistantAvatar.module.css';

interface AssistantAvatarProps {
  speaking: boolean;
}

export const AssistantAvatar = ({ speaking }: AssistantAvatarProps) => {
  return (
    <div className={styles.container}>
      <div className={styles.avatar}>
        <div className={styles.imageWrap}>
          <img src={logo} alt="ChatSF" className={styles.image} />
        </div>
        <div className={styles.face}>
          <div className={styles.eyes}>
            <span className={styles.eye} />
            <span className={styles.eye} />
          </div>
          <div className={`${styles.mouth} ${speaking ? styles.mouthSpeaking : ''}`} />
        </div>
      </div>
      <div className={styles.label}>ChatSF</div>
    </div>
  );
};

