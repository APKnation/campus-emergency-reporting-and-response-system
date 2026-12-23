/** Removes spaces and unifies case and separators: "t00 00 00000" becomes "T00-00-00000". */
export const normalizeStudentNumber = (value: unknown): unknown => {
  if (typeof value !== 'string') return value;
  const text = value.trim().toUpperCase();
  const match = /^T(\d{2})(\d{2})(\d{5})$/.exec(text.replace(/[\s./_-]/g, ''));
  return match ? `T${match[1]}-${match[2]}-${match[3]}` : text;
};

export const STUDENT_NUMBER_PATTERN = /^T\d{2}-\d{2}-\d{5}$/;
export const STUDENT_NUMBER_MESSAGE = 'Student number is not valid. Use the format TXX-XX-XXXXX';
