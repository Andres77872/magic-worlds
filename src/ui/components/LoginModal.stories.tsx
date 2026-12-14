import type { Decorator, Meta, StoryObj } from '@storybook/react-vite'
import type { ComponentProps } from 'react'
import { useState } from 'react'
import { AuthContext } from '@/app/providers/AuthProvider'
import { Button } from '../primitives'
import { LoginModal } from './LoginModal'

type AuthValue = NonNullable<ComponentProps<typeof AuthContext.Provider>['value']>

const guestAuth: AuthValue = {
  isAuthenticated: false,
  user: null,
  token: null,
  projects: [],
  isLoading: false,
  error: null,
  sessionPhase: 'signed_out',
  authEpoch: 0,
  accountKey: 'storybook',
  userHash: null,
  isLoginModalOpen: false,
  login: async () => false,
  register: async () => false,
  loginWithGoogle: async () => {},
  completeGoogleLogin: async () => false,
  logout: async () => {},
  continueSignedOut: () => {},
  updateUser: () => {},
  clearError: () => {},
  openLoginModal: () => {},
  closeLoginModal: () => {},
}

const withAuth: Decorator = function Provided(Story) {
  return (
    <AuthContext.Provider value={guestAuth}>
      <Story />
    </AuthContext.Provider>
  )
}

function LoginModalDemo({ firstVisit = false }: { firstVisit?: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button onClick={() => setOpen(true)}>Open login</Button>
      <LoginModal isOpen={open} onAcknowledge={firstVisit ? () => {} : undefined} onClose={() => setOpen(false)} />
    </>
  )
}

const meta = {
  title: 'Components/LoginModal',
  component: LoginModal,
  tags: ['autodocs'],
  decorators: [withAuth],
  parameters: {
    layout: 'centered',
    docs: { description: { component: 'Sign in, register or request a recovery email. The first visit includes the age check. Authentication is mocked.' } },
  },
  argTypes: {
    isOpen: { control: false },
    onClose: { control: false },
  },
  args: { isOpen: false, onClose: () => {} },
} satisfies Meta<typeof LoginModal>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = { render: () => <LoginModalDemo /> }

export const FirstVisit: Story = { render: () => <LoginModalDemo firstVisit /> }
