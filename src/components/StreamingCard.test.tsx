import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { StreamingCard } from './StreamingCard';

describe('StreamingCard', () => {
  it('코드 탭이 선택된 상태로 스트리밍 중인 코드를 보여준다', () => {
    render(<StreamingCard prompt="버튼" code="const Btn = () =>" />);
    expect(screen.getByRole('tab', { name: '코드' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('const Btn = () =>')).toBeInTheDocument();
  });

  it('미리보기 탭은 생성이 끝날 때까지 비활성화한다', () => {
    render(<StreamingCard prompt="버튼" code="" />);
    expect(screen.getByRole('tab', { name: '미리보기' })).toBeDisabled();
  });

  it('생성 중임을 상태 영역으로 알린다', () => {
    render(<StreamingCard prompt="버튼" code="" />);
    expect(screen.getByRole('status')).toHaveTextContent('코드를 생성하고 있습니다');
  });
});
