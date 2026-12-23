import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PANEL_KEYS } from '@/features/panels/queries'
import { isDemoMode } from '@/lib/demo'
import { archiveDocument, fetchDocuments, openDocument, saveDocument } from './api'
import type { DocInput, DocsPanel, DocUpload } from './types'

const demoModule = () => import('./demo')
const KEY = [...PANEL_KEYS.all, 'hujjatlar']

export function useDocuments(enabled = true) {
  const demo = import.meta.env.DEV && isDemoMode()
  return useQuery<DocsPanel>({
    queryKey: [...KEY, demo ? 'demo' : 'live'],
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoDocuments(new Date()))
        : fetchDocuments(),
    staleTime: 5 * 60_000,
    enabled,
  })
}

/** Asl nusxa xotirada saqlanib qolmaydi: har safar serverdan olinadi (va yozib qo'yiladi) */
export function useOpenDocument() {
  const queryClient = useQueryClient()
  const demo = import.meta.env.DEV && isDemoMode()
  return useMutation<DocUpload, Error, string>({
    mutationFn: (fileId) =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoOpen())
        : openDocument(fileId),
    gcTime: 0,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  })
}

export function useSaveDocument() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: DocInput) => saveDocument(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  })
}

export function useArchiveDocument() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string | null }) =>
      archiveDocument(id, reason),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  })
}
