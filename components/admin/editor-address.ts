import type { Template } from '@/src/lib/layouts';

export const EDITOR = '/admin/build/editor';
export const editorOf = ({ page, template }: { page?: string; template?: Template }) => `${EDITOR}${page ? `?page=${encodeURIComponent(page)}` : template ? `?template=${template}` : ''}`;
