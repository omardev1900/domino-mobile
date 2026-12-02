import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { ReleaseNotesPanel } from '../ReleaseNotesPanel';

it('met en avant les notes 2.5.8, conserve les notes 2.5.7 et permet de fermer la fenêtre', () => {
    const close = jest.fn();
    const view = render(<ReleaseNotesPanel onClose={close} />);
    expect(view.getAllByText('Version 2.5.8')).toHaveLength(2);
    expect(view.getByText('Version 2.5.7')).toBeTruthy();
    expect(view.getByText('À LA UNE')).toBeTruthy();
    expect(view.getByText('Multijoueur')).toBeTruthy();
    expect(view.getByText('Premium')).toBeTruthy();
    expect(view.getByText(/dès le premier envoi/)).toBeTruthy();
    expect(view.getByText(/popup de réserve faible/)).toBeTruthy();
    fireEvent.press(view.getByLabelText('Fermer les notes de version'));
    expect(close).toHaveBeenCalledTimes(1);
});
