import { formatUtcTime } from '../lib/constants.js';

// Renders plain text with safe markdown-lite (bold / code), no raw HTML.
const renderBody = (text) => {
  const parts = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0;
  let m;
  let key = 0;
  while ((m = regex.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const token = m[0];
    if (token.startsWith('**')) {
      parts.push(<strong key={key++}>{token.slice(2, -2)}</strong>);
    } else {
      parts.push(<code key={key++}>{token.slice(1, -1)}</code>);
    }
    last = m.index + token.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
};

const pad = (n) => String(n).padStart(2, '0');

const Message = ({ message }) => {
  const t = new Date(message.timestamp);
  const stamp = `${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}:${pad(t.getUTCSeconds())} UTC`;

  return (
    <div className={`msg ${message.sender === 'user' ? 'user' : 'bot'}`}>
      <div className="msg-role">
        {message.sender === 'user' ? '> YOU' : '> CRYPTO_RAG [DEEPSEEK]'}
      </div>
      <div className="msg-body">{renderBody(message.text)}</div>

      {message.sender !== 'user' && message.sources?.length > 0 && (
        <div className="rag-nodes">
          {message.sources.map((src, i) => (
            <details className="rag-node" key={i}>
              <summary>
                [SRC_{pad(i + 1)} // DOC_REF]
              </summary>
              <div className="rag-node-body">{src}</div>
            </details>
          ))}
        </div>
      )}

      <div className="msg-meta">[{formatUtcTime(message.timestamp) || stamp}]</div>
    </div>
  );
};

export default Message;
