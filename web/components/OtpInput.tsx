import { useRef, useState, KeyboardEvent, ClipboardEvent, ChangeEvent } from 'react';

interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  onComplete?: (value: string) => void;
  error?: string;
  length?: number;
}

export default function OtpInput({
  value,
  onChange,
  onComplete,
  error,
  length = 6
}: OtpInputProps) {
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const [localValue, setLocalValue] = useState<string[]>(
    value ? value.split('').slice(0, length) : Array(length).fill('')
  );

  const focusInput = (index: number) => {
    if (inputRefs.current[index]) {
      inputRefs.current[index]?.focus();
    }
  };

  const handleChange = (index: number, digit: string) => {
    // Only allow digits
    if (digit && !/^\d$/.test(digit)) return;

    const newValue = [...localValue];
    newValue[index] = digit;
    setLocalValue(newValue);

    const otpString = newValue.join('');
    onChange(otpString);

    // Auto-focus next input
    if (digit && index < length - 1) {
      focusInput(index + 1);
    }

    // Call onComplete when all digits are filled
    if (otpString.length === length && onComplete) {
      onComplete(otpString);
    }
  };

  const handleKeyDown = (index: number, e: KeyboardEvent<HTMLInputElement>) => {
    // Handle backspace
    if (e.key === 'Backspace') {
      e.preventDefault();

      if (localValue[index]) {
        // Clear current digit
        const newValue = [...localValue];
        newValue[index] = '';
        setLocalValue(newValue);
        onChange(newValue.join(''));
      } else if (index > 0) {
        // Move to previous input and clear it
        const newValue = [...localValue];
        newValue[index - 1] = '';
        setLocalValue(newValue);
        onChange(newValue.join(''));
        focusInput(index - 1);
      }
    }

    // Handle arrow keys
    if (e.key === 'ArrowLeft' && index > 0) {
      focusInput(index - 1);
    }
    if (e.key === 'ArrowRight' && index < length - 1) {
      focusInput(index + 1);
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pastedData = e.clipboardData.getData('text/plain').trim();

    // Only accept digits
    const digits = pastedData.replace(/\D/g, '').slice(0, length);

    if (digits) {
      const newValue = digits.split('');
      // Pad with empty strings if needed
      while (newValue.length < length) {
        newValue.push('');
      }
      setLocalValue(newValue);
      onChange(digits);

      // Focus last filled input or first empty one
      const focusIndex = Math.min(digits.length, length - 1);
      focusInput(focusIndex);

      // Call onComplete if all digits filled
      if (digits.length === length && onComplete) {
        onComplete(digits);
      }
    }
  };

  const handleInputChange = (index: number, e: ChangeEvent<HTMLInputElement>) => {
    const digit = e.target.value.slice(-1); // Get only the last character
    handleChange(index, digit);
  };

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex gap-2 justify-center">
        {Array.from({ length }).map((_, index) => (
          <input
            key={index}
            ref={(el) => { inputRefs.current[index] = el }}
            type="text"
            inputMode="numeric"
            maxLength={1}
            value={localValue[index] || ''}
            onChange={(e) => handleInputChange(index, e)}
            onKeyDown={(e) => handleKeyDown(index, e)}
            onPaste={handlePaste}
            onFocus={(e) => e.target.select()}
            className={`w-12 h-14 text-center text-2xl font-semibold border-2 rounded-lg
              focus:outline-none focus:ring-2 transition-all
              ${error
                ? 'border-red-300 focus:border-red-500 focus:ring-red-200'
                : 'border-sage-300 focus:border-sage-500 focus:ring-sage-200'
              }
            `}
            aria-label={`Digit ${index + 1}`}
          />
        ))}
      </div>
      {error && (
        <p className="text-sm text-red-600 text-center">{error}</p>
      )}
    </div>
  );
}
