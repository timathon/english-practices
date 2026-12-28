import React from 'react';
import { PoemQuestion, IdiomQuestion } from '../../services/api';

interface QuizModalFooterProps {
  q: PoemQuestion | IdiomQuestion;
  currentIndex: number;
  currentRoundQuestions: (PoemQuestion | IdiomQuestion)[];
  roundMistakenIds: string[];
  feedback: { isCorrect: boolean; text: string } | null;
  hasSelection: boolean;
  onToggleSelectQuestion?: (qId: string) => void;
  isQuestionSelected?: boolean;
  selectedCount?: number;
  onConfirmPublish?: () => void;
  isPurePreview?: boolean;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onAdvanceNext: () => void;
  onVerify: () => void;
  onRetryCurrent?: () => void;
}

export const QuizModalFooter: React.FC<QuizModalFooterProps> = ({
  q: _q,
  currentIndex,
  currentRoundQuestions,
  roundMistakenIds,
  feedback,
  hasSelection,
  onToggleSelectQuestion,
  isQuestionSelected = false,
  selectedCount = 0,
  onConfirmPublish,
  isPurePreview = false,
  onClose,
  onPrev,
  onNext,
  onAdvanceNext,
  onVerify,
  onRetryCurrent,
}) => {
  const isPreviewMode = !!(onToggleSelectQuestion || onConfirmPublish || isPurePreview);
  const isNextDisabled = currentIndex === currentRoundQuestions.length - 1 || (!isPreviewMode && feedback === null);
  const isSubmitDisabled = feedback !== null || !hasSelection;

  return (
    <div className="bg-white border-t border-slate-200 flex flex-col">
      <div className="p-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            onClick={onPrev}
            disabled={currentIndex === 0}
            className="px-3 py-2 text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl disabled:opacity-30 transition cursor-pointer disabled:cursor-not-allowed"
          >
            ← 上一题
          </button>

          {currentIndex === currentRoundQuestions.length - 1 && feedback !== null ? (
            <button
              onClick={onAdvanceNext}
              className="px-4 py-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl shadow-md transition flex items-center gap-1.5 animate-bounce cursor-pointer"
            >
              {roundMistakenIds.length > 0 ? (
                <span>🔄 重练错题 ({roundMistakenIds.length}题) →</span>
              ) : (
                <span>🎉 完成打卡 & 查看成绩 →</span>
              )}
            </button>
          ) : (
            <button
              onClick={onNext}
              disabled={isNextDisabled}
              className={`px-4 py-2 text-xs font-bold rounded-xl transition shadow-xs flex items-center gap-1 ${
                !isNextDisabled
                  ? 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-indigo-200 shadow-md cursor-pointer animate-pulse'
                  : 'bg-slate-100 text-slate-400 opacity-40 cursor-not-allowed'
              }`}
              title={isNextDisabled && !isPreviewMode ? '请先提交当前题目的答案' : ''}
            >
              下一题 →
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {isPreviewMode && feedback !== null && !feedback.isCorrect && onRetryCurrent && (
            <button
              type="button"
              onClick={onRetryCurrent}
              title="学生正式作答时不会看到此“再试一次”按钮"
              className="px-4 py-2.5 font-bold text-xs rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-300 transition cursor-pointer active:scale-95"
            >
              🔄 再试一次
            </button>
          )}
          <button
            onClick={onVerify}
            disabled={isSubmitDisabled}
            className={`px-6 py-2.5 font-bold text-xs rounded-xl transition ${
              feedback !== null
                ? 'bg-slate-200 text-slate-400 cursor-not-allowed shadow-none'
                : !hasSelection
                  ? 'bg-slate-200 text-slate-400 cursor-not-allowed shadow-none opacity-60'
                  : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-200 cursor-pointer active:scale-95'
            }`}
          >
            {feedback !== null ? '✓ 已检查答案' : '✅ 检查答案'}
          </button>
        </div>
      </div>

      {onConfirmPublish && (
        <div className="h-16 px-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
          {onToggleSelectQuestion && _q && (
            <label
              onClick={e => e.stopPropagation()}
              className={`h-7 w-40 justify-center px-3 rounded-full border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition select-none whitespace-nowrap ${
                isQuestionSelected
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100'
                  : 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100 animate-pulse'
              }`}
            >
              <input
                type="checkbox"
                checked={isQuestionSelected}
                onChange={() => onToggleSelectQuestion(_q.id)}
                className="w-3.5 h-3.5 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500 cursor-pointer"
              />
              <span>{isQuestionSelected ? '✓ 已选为此作业题目' : '点击加入作业'}</span>
            </label>
          )}
          <div className="text-xs font-bold text-slate-600 whitespace-nowrap">
            已选 <span className="text-emerald-600 text-sm">{selectedCount}</span> 题
          </div>
          <button
            onClick={() => {
              onClose();
              onConfirmPublish();
            }}
            className="w-28 shrink-0 py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm rounded-xl shadow-lg transition flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99]"
          >
            <span>作业设定</span>
          </button>
        </div>
      )}
    </div>
  );
};
