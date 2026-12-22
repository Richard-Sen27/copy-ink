/** Like `next/image`, this only resolves inside Next's bundler. */
const router = { push: () => {}, refresh: () => {} }

export const useRouter = (): typeof router => router
export const usePathname = (): string => '/'
