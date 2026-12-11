import { useState } from 'react';
import { registerCustomer } from '../services/customerService';
import type { CustomerRegistrationInput, CustomerRegistrationResult } from '../types/customer';

export function useCustomerRegistration() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<CustomerRegistrationResult | null>(null);

  const submit = async (input: CustomerRegistrationInput) => {
    setLoading(true);
    setError('');
    try {
      const created = await registerCustomer(input);
      setResult(created);
      return created;
    } catch (err) {
      setError((err as { message?: string }).message ?? 'Unable to register customer');
      throw err;
    } finally {
      setLoading(false);
    }
  };

  return { loading, error, result, submit, setResult, setError };
}
