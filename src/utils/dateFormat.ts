export interface FormattedJoinDate {
  date: string;
  time: string;
  full: string;
  relative: string;
}

/**
 * Shared registration date/time formatter.
 * Extracted from AdminUserDirectory so lightweight consumers (AdminDashboard, AdminUserMap)
 * do not statically pull in the full user directory / PDF export chunk.
 */
export const formatJoinDate = (createdAt?: string): FormattedJoinDate => {
  if (!createdAt) {
    return { date: 'Initial Record', time: '', full: 'Initial Record (Legacy)', relative: '' };
  }
  try {
    const d = new Date(createdAt);
    if (isNaN(d.getTime())) {
      return { date: 'Initial Record', time: '', full: 'Initial Record', relative: '' };
    }

    const date = d.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });

    const time = d.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });

    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    let relative = '';
    if (diffDays === 0) {
      const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
      if (diffHours === 0) {
        const diffMins = Math.floor(diffMs / (1000 * 60));
        relative = diffMins <= 1 ? 'Just now' : `${diffMins}m ago`;
      } else {
        relative = `${diffHours}h ago`;
      }
    } else if (diffDays === 1) {
      relative = 'Yesterday';
    } else if (diffDays < 30) {
      relative = `${diffDays}d ago`;
    }

    return {
      date,
      time,
      full: `${date} at ${time}`,
      relative,
    };
  } catch {
    return { date: 'Initial Record', time: '', full: 'Initial Record', relative: '' };
  }
};
