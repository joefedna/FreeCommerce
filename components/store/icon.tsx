import {
  Award, Check, Clock, Droplet, Flame, Gift, Hand, Heart, Leaf, Mail, MapPin, MessageCircle, Package, Phone, Recycle, RefreshCw, Scissors,
  ShieldCheck, Sparkles, Star, Store, Sun, Truck, Wallet, type LucideIcon,
} from 'lucide-react';
import type { IconName } from '@/src/lib/layouts';

export const ICON: Record<IconName, LucideIcon> = {
  truck: Truck, shield: ShieldCheck, leaf: Leaf, heart: Heart, star: Star, gift: Gift, clock: Clock, refresh: RefreshCw, wallet: Wallet, phone: Phone,
  message: MessageCircle, mail: Mail, pin: MapPin, store: Store, package: Package, sparkles: Sparkles, hand: Hand, award: Award, sun: Sun, flame: Flame,
  droplet: Droplet, scissors: Scissors, recycle: Recycle, check: Check,
};

export function Icon({ name, className = 'size-6' }: { name: IconName | ''; className?: string }) {
  const Shape = name && ICON[name];
  return Shape ? <Shape aria-hidden strokeWidth={1.6} className={className} /> : null;
}
