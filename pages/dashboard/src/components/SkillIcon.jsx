import { BookOpen, FileText, Headphones, PenTool } from 'lucide-react';
import './SkillIcon.css';

const ICONS = { listening: Headphones, reading: BookOpen, writing: PenTool, fullmock: FileText };

export default function SkillIcon({ type, size = 'md' }) {
    const Icon = ICONS[type] || FileText;
    return (
        <span className={`skill-icon skill-icon-${size}`} aria-hidden="true">
            <Icon size={size === 'lg' ? 24 : 18} />
        </span>
    );
}
