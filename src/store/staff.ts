import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { dayKey, uid } from '../utils/format';
import { useCashStore } from './cash';

export type SalaryType = 'monthly' | 'daily';
export type AttendanceStatus = 'present' | 'absent' | 'half';
export type PaymentKind = 'salary' | 'advance';

export type Employee = {
  id: string;
  name: string;
  phone?: string;
  salaryType: SalaryType;
  salary: number;
  createdAt: number;
};

export type StaffPayment = {
  id: string;
  employeeId: string;
  amount: number;
  kind: PaymentKind;
  note?: string;
  date: number;
  createdAt: number;
  /** linked cash book entry, removed together with the payment */
  cashEntryId?: string;
};

export type MonthSummary = {
  daysInMonth: number;
  present: number;
  half: number;
  absent: number;
  earned: number;
  paid: number;
  remaining: number;
};

type EmployeeInput = Omit<Employee, 'id' | 'createdAt'>;
type PaymentInput = Omit<StaffPayment, 'id' | 'createdAt' | 'cashEntryId'>;

export type StaffState = {
  employees: Employee[];
  attendance: Record<string, AttendanceStatus>;
  payments: StaffPayment[];
  addEmployee(e: EmployeeInput): Employee;
  updateEmployee(id: string, patch: Partial<EmployeeInput>): void;
  removeEmployee(id: string): void;
  setAttendance(employeeId: string, day: string, status: AttendanceStatus): void;
  clearAttendance(employeeId: string, day: string): void;
  addPayment(p: PaymentInput): StaffPayment;
  removePayment(id: string): void;
  reset(): void;
};

export const attendanceKey = (employeeId: string, day: string) => `${employeeId}|${day}`;

/** dayKey for a calendar date (month is 0-based). */
export const dayKeyOf = (year: number, month: number, day: number) =>
  dayKey(new Date(year, month, day, 12).getTime());

const round2 = (n: number) => Math.round(n * 100) / 100;

type StaffData = Pick<StaffState, 'employees' | 'attendance' | 'payments'>;

/** Attendance + payroll figures for one employee in one month (month is 0-based). */
export function selectMonthSummary(
  state: StaffData,
  employeeId: string,
  year: number,
  month: number,
): MonthSummary {
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  let present = 0;
  let half = 0;
  let absent = 0;
  for (let d = 1; d <= daysInMonth; d++) {
    const s = state.attendance[attendanceKey(employeeId, dayKeyOf(year, month, d))];
    if (s === 'present') present++;
    else if (s === 'half') half++;
    else if (s === 'absent') absent++;
  }
  const employee = state.employees.find((e) => e.id === employeeId);
  const worked = present + half / 2;
  const salary = employee?.salary ?? 0;
  const earned = round2(
    employee?.salaryType === 'monthly' ? (salary * worked) / daysInMonth : salary * worked,
  );
  const from = new Date(year, month, 1).getTime();
  const to = new Date(year, month + 1, 1).getTime();
  const paid = round2(
    state.payments
      .filter((p) => p.employeeId === employeeId && p.date >= from && p.date < to)
      .reduce((sum, p) => sum + p.amount, 0),
  );
  return { daysInMonth, present, half, absent, earned, paid, remaining: round2(earned - paid) };
}

const initial: StaffData = { employees: [], attendance: {}, payments: [] };

export const useStaffStore = create<StaffState>()(
  persist(
    (set, get) => ({
      ...initial,

      addEmployee: (e) => {
        const employee: Employee = { ...e, id: uid(), createdAt: Date.now() };
        set((s) => ({ employees: [...s.employees, employee] }));
        return employee;
      },

      updateEmployee: (id, patch) =>
        set((s) => ({
          employees: s.employees.map((e) => (e.id === id ? { ...e, ...patch } : e)),
        })),

      removeEmployee: (id) =>
        set((s) => {
          const attendance: Record<string, AttendanceStatus> = {};
          const prefix = `${id}|`;
          for (const k of Object.keys(s.attendance)) {
            if (!k.startsWith(prefix)) attendance[k] = s.attendance[k];
          }
          return {
            employees: s.employees.filter((e) => e.id !== id),
            payments: s.payments.filter((p) => p.employeeId !== id),
            attendance,
          };
        }),

      setAttendance: (employeeId, day, status) =>
        set((s) => ({
          attendance: { ...s.attendance, [attendanceKey(employeeId, day)]: status },
        })),

      clearAttendance: (employeeId, day) =>
        set((s) => {
          const attendance = { ...s.attendance };
          delete attendance[attendanceKey(employeeId, day)];
          return { attendance };
        }),

      addPayment: (p) => {
        const name = get().employees.find((e) => e.id === p.employeeId)?.name ?? '';
        const entry = useCashStore.getState().addEntry({
          type: 'out',
          amount: p.amount,
          note: `${p.kind === 'salary' ? 'راتب' : 'تسبيق'}: ${name}`,
          date: p.date,
          source: 'salary',
        });
        const payment: StaffPayment = {
          ...p,
          id: uid(),
          createdAt: Date.now(),
          cashEntryId: entry?.id,
        };
        set((s) => ({ payments: [payment, ...s.payments] }));
        return payment;
      },

      removePayment: (id) => {
        const payment = get().payments.find((p) => p.id === id);
        if (!payment) return;
        if (payment.cashEntryId) useCashStore.getState().removeEntry(payment.cashEntryId);
        set((s) => ({ payments: s.payments.filter((p) => p.id !== id) }));
      },

      reset: () => set({ ...initial }),
    }),
    { name: 'daftari/staff', storage: createJSONStorage(() => AsyncStorage) },
  ),
);
