// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ScoreInput } from './ScoreInput.jsx'

afterEach(() => {
  cleanup()
})

describe('ScoreInput', () => {
  it('validates a multiple of 100 on click or Enter key and clears input', () => {
    const onValidate = vi.fn()
    const onBust = vi.fn()

    render(
      <ScoreInput
        currentPlayer={{ name: 'Alice', hasOpened: true }}
        onValidate={onValidate}
        onBust={onBust}
      />
    )

    const input = screen.getByLabelText('Score du tour')
    fireEvent.change(input, { target: { value: '400' } })
    fireEvent.keyDown(input, { key: 'Enter' })

    expect(onValidate).toHaveBeenCalledWith(400)
    expect(input.value).toBe('')

    // Next score via button click
    fireEvent.change(input, { target: { value: '600' } })
    fireEvent.click(screen.getByText('Valider'))
    expect(onValidate).toHaveBeenCalledWith(600)
  })

  it('prevents validating below 500 when opening is needed', () => {
    const onValidate = vi.fn()

    render(
      <ScoreInput
        currentPlayer={{ name: 'Bob', hasOpened: false }}
        onValidate={onValidate}
        onBust={vi.fn()}
      />
    )

    expect(screen.getByText('ouverture 500')).toBeTruthy()

    const input = screen.getByLabelText('Score du tour')
    fireEvent.change(input, { target: { value: '300' } })
    expect(screen.getByText('Valider').disabled).toBe(true)

    fireEvent.change(input, { target: { value: '500' } })
    expect(screen.getByText('Valider').disabled).toBe(false)
  })

  it('allows multiples of 50 only when allowNonMultipleOf100 is true', () => {
    const onValidate = vi.fn()

    const { rerender } = render(
      <ScoreInput
        currentPlayer={{ name: 'Alice', hasOpened: true }}
        onValidate={onValidate}
        onBust={vi.fn()}
        allowNonMultipleOf100={false}
      />
    )

    const input = screen.getByLabelText('Score du tour')
    fireEvent.change(input, { target: { value: '350' } })
    expect(screen.getByText('Valider').disabled).toBe(true)

    rerender(
      <ScoreInput
        currentPlayer={{ name: 'Alice', hasOpened: true }}
        onValidate={onValidate}
        onBust={vi.fn()}
        allowNonMultipleOf100={true}
      />
    )
    expect(screen.getByText('Valider').disabled).toBe(false)
  })

  it('calls onBust with accumulatedPoints when assuranceActive is true and score is valid', () => {
    const onBust = vi.fn()

    render(
      <ScoreInput
        currentPlayer={{ name: 'Alice', hasOpened: true }}
        onValidate={vi.fn()}
        onBust={onBust}
        assuranceActive={true}
      />
    )

    const input = screen.getByLabelText('Score du tour')
    fireEvent.change(input, { target: { value: '750' } })
    fireEvent.click(screen.getByText('Échec'))

    expect(onBust).toHaveBeenCalledWith({ accumulatedPoints: 750 })
    expect(input.value).toBe('')
  })

  it('calls onBust with no arguments when assuranceActive is false', () => {
    const onBust = vi.fn()

    render(
      <ScoreInput
        currentPlayer={{ name: 'Alice', hasOpened: true }}
        onValidate={vi.fn()}
        onBust={onBust}
        assuranceActive={false}
      />
    )

    const input = screen.getByLabelText('Score du tour')
    fireEvent.change(input, { target: { value: '750' } })
    fireEvent.click(screen.getByText('Échec'))

    expect(onBust).toHaveBeenCalledWith()
  })

  it('renders bomb target selector when bombHolder and score >= 1000', () => {
    const onValidate = vi.fn()
    const players = [{ name: 'Alice' }, { name: 'Bob' }, { name: 'Charly' }]

    render(
      <ScoreInput
        currentPlayer={{ name: 'Alice', hasOpened: true }}
        onValidate={onValidate}
        onBust={vi.fn()}
        bombHolder={true}
        players={players}
        currentPlayerIndex={0}
      />
    )

    const input = screen.getByLabelText('Score du tour')
    fireEvent.change(input, { target: { value: '900' } })
    expect(screen.queryByTestId('bomb-target-select')).toBeNull()

    fireEvent.change(input, { target: { value: '1200' } })
    const select = screen.getByTestId('bomb-target-select')
    expect(select).toBeTruthy()
    expect(select.className).toContain('turn__select')

    // Default target is Bob (index 1). Change to Charly (index 2).
    fireEvent.change(select, { target: { value: '2' } })
    fireEvent.click(screen.getByText('Valider'))

    expect(onValidate).toHaveBeenCalledWith(1200, { bombTargetIndex: 2 })
  })

  it('respects isLocked and displays lockMessage and errorMessage', () => {
    render(
      <ScoreInput
        currentPlayer={{ name: 'Alice', hasOpened: true }}
        onValidate={vi.fn()}
        onBust={vi.fn()}
        isLocked={true}
        lockMessage="Verrouillé pour revue"
        errorMessage="Erreur test"
      />
    )

    expect(screen.getByText('Verrouillé pour revue')).toBeTruthy()
    expect(screen.getByText('Erreur test')).toBeTruthy()
    expect(screen.getByText('Valider').disabled).toBe(true)
    expect(screen.getByText('Échec').disabled).toBe(true)
    expect(screen.getByLabelText('Score du tour').disabled).toBe(true)
  })

  it('allows opening below 500 when activeTurnModifiers boost score above openingScore', () => {
    const onValidate = vi.fn()

    const { rerender } = render(
      <ScoreInput
        currentPlayer={{ name: 'Bob', hasOpened: false }}
        onValidate={onValidate}
        onBust={vi.fn()}
        openingScore={600}
        activeTurnModifiers={{}}
      />
    )

    expect(screen.getByText('ouverture 600')).toBeTruthy()

    const input = screen.getByLabelText('Score du tour')
    fireEvent.change(input, { target: { value: '300' } })
    expect(screen.getByText('Valider').disabled).toBe(true)

    rerender(
      <ScoreInput
        currentPlayer={{ name: 'Bob', hasOpened: false }}
        onValidate={onValidate}
        onBust={vi.fn()}
        openingScore={600}
        activeTurnModifiers={{ doubleur: true }}
      />
    )
    expect(screen.getByText('Valider').disabled).toBe(false)
    fireEvent.click(screen.getByText('Valider'))
    expect(onValidate).toHaveBeenCalledWith(300)
  })

  it('adds quick shortcut values and clears score', () => {
    const onValidate = vi.fn()

    render(
      <ScoreInput
        currentPlayer={{ name: 'Alice', hasOpened: true, score: 0 }}
        onValidate={onValidate}
        onBust={vi.fn()}
      />
    )

    const input = screen.getByLabelText('Score du tour')
    expect(screen.queryByText('+1000')).toBeNull()
    fireEvent.click(screen.getByText('+500'))
    expect(input.value).toBe('500')
    fireEvent.click(screen.getByText('+400'))
    fireEvent.click(screen.getByText('+300'))
    fireEvent.click(screen.getByText('+100'))
    fireEvent.click(screen.getByText('+50'))
    expect(input.value).toBe('1350')

    fireEvent.click(screen.getByLabelText('Effacer le score'))
    expect(input.value).toBe('')
  })

  it('shows live effective score preview with collision, tier, exact win and warning states', () => {
    const players = [
      { name: 'Alice', score: 9000, hasOpened: true, highestTierReached: 0 },
      { name: 'Bob', score: 9600, hasOpened: true, status: {} },
    ]

    const { rerender } = render(
      <ScoreInput
        currentPlayer={players[0]}
        players={players}
        currentPlayerIndex={0}
        onValidate={vi.fn()}
        onBust={vi.fn()}
        targetScore={10000}
        tiers={[9500]}
        activeTurnModifiers={{ doubleur: true }}
      />
    )

    const input = screen.getByLabelText('Score du tour')
    fireEvent.change(input, { target: { value: '300' } })
    const preview = screen.getByTestId('score-preview')
    expect(preview.textContent).toContain('300 → 600 pts')
    expect(preview.textContent).toContain('Collision avec Bob')
    expect(preview.textContent).toContain('Palier')

    fireEvent.change(input, { target: { value: '500' } })
    expect(screen.getByTestId('score-preview').textContent).toContain('Victoire exacte')

    fireEvent.change(input, { target: { value: '600' } })
    expect(screen.getByTestId('score-preview').textContent).toContain('Dépassement')

    rerender(
      <ScoreInput
        currentPlayer={players[0]}
        players={players}
        currentPlayerIndex={0}
        onValidate={vi.fn()}
        onBust={vi.fn()}
        activeTurnModifiers={{ contratTarget: 800 }}
      />
    )
    expect(screen.getByTestId('score-preview').textContent).toContain('Contrat manqué')

    rerender(
      <ScoreInput
        currentPlayer={players[0]}
        players={players}
        currentPlayerIndex={0}
        onValidate={vi.fn()}
        onBust={vi.fn()}
        activeTurnModifiers={{ toutOuRien: true }}
      />
    )
    expect(screen.getByTestId('score-preview').textContent).toContain('Tout ou Rien manqué')

    rerender(
      <ScoreInput
        currentPlayer={{ ...players[0], status: { cursed: true } }}
        players={players}
        currentPlayerIndex={0}
        onValidate={vi.fn()}
        onBust={vi.fn()}
      />
    )
    fireEvent.change(input, { target: { value: '400' } })
    expect(screen.getByTestId('score-preview').textContent).toContain('Malédiction')
  })

  it('applies tableMultiplier and allows overshoot win preview', () => {
    render(
      <ScoreInput
        currentPlayer={{ name: 'Alice', score: 99000, hasOpened: true, highestTierReached: 80000 }}
        onValidate={vi.fn()}
        onBust={vi.fn()}
        targetScore={100000}
        tableMultiplier={3}
        allowOvershootWin={true}
      />
    )
    const input = screen.getByLabelText('Score du tour')
    fireEvent.change(input, { target: { value: '500' } })
    expect(screen.getByTestId('score-preview').textContent).toContain('500 →')
    expect(screen.getByTestId('score-preview').textContent).toContain('Victoire !')
  })

  it('switches score preview to x1 precision finish when exact target is close', () => {
    render(
      <ScoreInput
        currentPlayer={{ name: 'Alice', score: 97000, hasOpened: true, highestTierReached: 80000 }}
        onValidate={vi.fn()}
        onBust={vi.fn()}
        targetScore={100000}
        tableMultiplier={8}
        allowOvershootWin={false}
      />
    )
    const input = screen.getByLabelText('Score du tour')
    fireEvent.change(input, { target: { value: '500' } })
    expect(screen.getByTestId('score-preview').textContent).toContain('97')
    expect(screen.getByTestId('score-preview').textContent).toContain('500')
    expect(screen.getByTestId('score-preview').textContent).not.toContain('Dépassement')
  })

  // Stated intent: a refused score shows its reason in place of the preview, with the
  // thresholds of the current game.
  it('says why a score that is not a valid step is refused', () => {
    const props = {
      currentPlayer: { name: 'Alice', hasOpened: true, score: 1200 },
      onValidate: vi.fn(),
      onBust: vi.fn(),
    }
    const { rerender } = render(<ScoreInput {...props} />)
    const input = screen.getByLabelText('Score du tour')

    fireEvent.change(input, { target: { value: '550' } })
    expect(screen.getByTestId('score-preview').textContent).toBe(
      'Score refusé : saisissez un multiple de 100.'
    )

    // Arrondi lowers the step to 50.
    rerender(<ScoreInput {...props} allowNonMultipleOf100={true} />)
    expect(screen.getByTestId('score-preview').textContent).not.toContain('refusé')
    fireEvent.change(input, { target: { value: '375' } })
    expect(screen.getByTestId('score-preview').textContent).toBe(
      'Score refusé : saisissez un multiple de 50.'
    )

    fireEvent.change(input, { target: { value: '' } })
    expect(screen.queryByTestId('score-preview')).toBeNull()
  })

  it('says why a score below the opening of the current game is refused', () => {
    const props = {
      currentPlayer: { name: 'Bob', hasOpened: false },
      onValidate: vi.fn(),
      onBust: vi.fn(),
      openingScore: 1000,
    }
    const { rerender } = render(<ScoreInput {...props} />)

    fireEvent.change(screen.getByLabelText('Score du tour'), { target: { value: '300' } })
    expect(screen.getByTestId('score-preview').textContent).toMatch(
      /^Ouverture non atteinte : 300 pts, minimum 1\s000\.$/
    )

    // The opening is judged on the counted score, and it wins over an outcome warning.
    rerender(
      <ScoreInput
        {...props}
        currentPlayer={{ name: 'Bob', hasOpened: false, status: { cursed: true } }}
        activeTurnModifiers={{ doubleur: true }}
      />
    )
    expect(screen.getByTestId('score-preview').textContent).toMatch(
      /^Ouverture non atteinte : 600 pts, minimum 1\s000\.$/
    )
  })
})
