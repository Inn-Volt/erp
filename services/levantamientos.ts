import { supabase } from '@/lib/supabase';
import type { Levantamiento } from '@/types/levantamiento';

export const levantamientosService = {
  async getById(id: string): Promise<Levantamiento | null> {
    const { data, error } = await supabase
      .from('levantamientos')
      .select('*')
      .eq('id', id)
      .single();
    if (error) return null;
    return data;
  },
};
