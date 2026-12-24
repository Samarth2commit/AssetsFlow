import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, Copy } from 'lucide-react';
import api from '../../services/api';
import { errorMessage, formatSlot, humanize } from '../../services/format';
import { useToast } from '../../contexts/ToastContext';
import ConfirmationDialog from '../ConfirmationDialog';
import { Badge, Button, Facts, Modal } from '../ui';

const TONES = { UPCOMING: 'info', ONGOING: 'success', COMPLETED: 'neutral', CANCELLED: 'danger' };

export const BookingDetails = ({ booking, canManage, onClose, onReschedule, onRepeat }) => {
  const { addToast } = useToast();
  const queryClient = useQueryClient();
  const [isConfirming, setIsConfirming] = useState(false);
  const cancel = useMutation({
    mutationFn: () => api.patch(`/api/bookings/${booking.id}/cancel`),
    onSuccess: () => { addToast('Booking cancelled', 'success'); onClose(); },
    onError: (e) => { addToast(errorMessage(e, 'Could not cancel the booking'), 'error'); setIsConfirming(false); },
    onSettled: () => { queryClient.invalidateQueries({ queryKey: ['bookings'] }); queryClient.invalidateQueries({ queryKey: ['home'] }); },
  });
  const facts = [
    ['What', booking.resource.name], ['When', formatSlot(booking.startDateTime, booking.endDateTime)],
    ['Booked for', booking.employee?.name], ['Department', booking.department?.name], ['Purpose', booking.purpose], ['Notes', booking.notes],
  ];

  return (
    <>
      <Modal
        isOpen
        onClose={onClose}
        title={booking.title}
        footer={canManage && (
          <div className="flex w-full flex-wrap justify-end gap-2">
            {['UPCOMING', 'ONGOING'].includes(booking.status) && <Button variant="danger" onClick={() => setIsConfirming(true)}>Cancel booking</Button>}
            <Button icon={Copy} onClick={() => onRepeat(booking)}>Book again</Button>
            {booking.status === 'UPCOMING' && <Button variant="primary" icon={CalendarClock} onClick={() => onReschedule(booking)}>Reschedule</Button>}
          </div>
        )}
      >
        <Badge tone={TONES[booking.status]}>{humanize(booking.status)}</Badge>
        <div className="mt-4"><Facts items={facts} /></div>
      </Modal>
      <ConfirmationDialog
        isOpen={isConfirming}
        onClose={() => setIsConfirming(false)}
        onConfirm={() => cancel.mutate()}
        isLoading={cancel.isPending}
        title="Cancel this booking?"
        message={`${booking.title}, ${formatSlot(booking.startDateTime, booking.endDateTime)}. The time becomes free for others.`}
        confirmText="Cancel booking"
        cancelText="Keep it"
      />
    </>
  );
};

export default BookingDetails;
