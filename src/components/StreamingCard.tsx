import { useEffect, useRef } from 'react';

interface StreamingCardProps {
  prompt: string;
  code: string;
}

export function StreamingCard({ prompt, code }: StreamingCardProps) {
  const blockRef = useRef<HTMLPreElement>(null);

  useEffect(() => {
    const el = blockRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [code]);

  return (
    <div className="window component-card component-card--streaming">
      <div className="window-title"><h3>생성 중</h3></div>
      <div className="card-header">
        <p className="card-prompt">{prompt}</p>
      </div>
      <div className="card-tabs" role="tablist">
        <button role="tab" aria-selected={false} className="tab" disabled>
          미리보기
        </button>
        <button role="tab" aria-selected={true} className="tab tab--active">
          코드
        </button>
      </div>
      <div className="card-content">
        <div className="code-panel">
          <div className="panel-header" role="status">
            <div className="loading-bar" aria-hidden="true">
              <i />
            </div>
            <h3>코드를 생성하고 있습니다...</h3>
          </div>
          <pre className="code-block" ref={blockRef}>
            <code>{code}</code>
          </pre>
        </div>
      </div>
    </div>
  );
}
