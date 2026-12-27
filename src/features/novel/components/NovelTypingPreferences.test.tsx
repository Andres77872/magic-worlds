import { fireEvent,render,screen } from '@testing-library/react'
import { expect,it,vi } from 'vitest'
import { DEFAULT_TYPING,PLAIN_TYPING } from '../utils/typingPreferences'
import { DEFAULT_COMPLETIONS } from '../utils/completions'
import { NovelTypingPreferences } from './NovelTypingPreferences'
it('offers a single literal-typing action and reports unavailable reopening hints',()=>{
    const onChange=vi.fn(),onClose=vi.fn()
    render(<NovelTypingPreferences open value={DEFAULT_TYPING} onChange={onChange} onClose={onClose} storageUnavailable/> )
    expect(screen.getByRole('status')).toHaveTextContent('This browser could not retain')
    fireEvent.click(screen.getByRole('button',{name:'Keep all typing literal'}));expect(onChange).toHaveBeenCalledWith(PLAIN_TYPING)
    fireEvent.click(screen.getByRole('button',{name:'Reset typing preferences'}));expect(onChange).toHaveBeenLastCalledWith(DEFAULT_TYPING)
    fireEvent.click(screen.getByRole('button',{name:'Done'}));expect(onClose).toHaveBeenCalledOnce()
})
it('changes one replacement family without changing the remaining author choices',()=>{
    const onChange=vi.fn()
    render(<NovelTypingPreferences open value={PLAIN_TYPING} onChange={onChange} onClose={()=>{}} storageUnavailable={false}/> )
    fireEvent.click(screen.getByRole('switch',{name:'Dashes and ellipses'}));expect(onChange).toHaveBeenCalledWith({...PLAIN_TYPING,punctuation:true})
    fireEvent.click(screen.getByRole('switch',{name:'Symbols and fractions'}));expect(onChange).toHaveBeenLastCalledWith({...PLAIN_TYPING,symbols:true})
})

it('changes only the display preference when showing invisible characters and resets both preference groups explicitly',()=>{
    const typing=vi.fn(),display=vi.fn()
    render(<NovelTypingPreferences open value={PLAIN_TYPING} onChange={typing} onClose={()=>{}} storageUnavailable={false} showInvisibles onShowInvisibles={display}/>)
    const toggle=screen.getByRole('switch',{name:'Show invisible characters'})
    expect(toggle).toBeChecked()
    fireEvent.click(toggle)
    expect(display).toHaveBeenCalledWith(false);expect(typing).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button',{name:'Reset typing preferences'}))
    expect(typing).toHaveBeenCalledWith(DEFAULT_TYPING);expect(display).toHaveBeenLastCalledWith(false)
})

it('turns completions on explicitly, offers their length only while on, and resets them to off',()=>{
    const completions=vi.fn()
    const view=render(<NovelTypingPreferences open value={DEFAULT_TYPING} onChange={()=>{}} onClose={()=>{}} storageUnavailable={false} completions={DEFAULT_COMPLETIONS} onCompletions={completions}/>)
    const toggle=screen.getByRole('switch',{name:'Completion shortcut'})
    expect(toggle).not.toBeChecked();expect(screen.queryByLabelText('Completion length')).not.toBeInTheDocument()
    fireEvent.click(toggle);expect(completions).toHaveBeenCalledWith({enabled:true,length:'sentence'})
    view.rerender(<NovelTypingPreferences open value={DEFAULT_TYPING} onChange={()=>{}} onClose={()=>{}} storageUnavailable={false} completions={{enabled:true,length:'sentence'}} onCompletions={completions}/>)
    expect(screen.getByRole('switch',{name:'Completion shortcut'})).toBeChecked()
    expect(screen.getByText(/Ctrl\+Shift\+Enter/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Reset typing preferences'}));expect(completions).toHaveBeenLastCalledWith(DEFAULT_COMPLETIONS)
})

// ticket: the connected Typing preferences drawer showed two identical switches.
it('has one browser dictionary switch and resets it with the other typing preferences',()=>{
    const spelling=vi.fn()
    render(<NovelTypingPreferences open value={DEFAULT_TYPING} onChange={vi.fn()} onClose={vi.fn()} storageUnavailable={false}
        spelling onSpelling={spelling}/>)
    const control=screen.getByRole('switch',{name:'Browser spell check'})
    expect(control).toBeChecked()
    fireEvent.click(control)
    expect(spelling).toHaveBeenCalledExactlyOnceWith(false)
    fireEvent.click(screen.getByRole('button',{name:'Reset typing preferences'}))
    expect(spelling).toHaveBeenCalledTimes(2)
    expect(spelling).toHaveBeenLastCalledWith(false)
})
