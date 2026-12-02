import u1 from '../../../v2-data/A5A/a5a-u1/a5a-u1-vocab-guide.json'
import u2 from '../../../v2-data/A5A/a5a-u2/a5a-u2-vocab-guide.json'
import u3 from '../../../v2-data/A5A/a5a-u3/a5a-u3-vocab-guide.json'
import u4 from '../../../v2-data/A5A/a5a-u4/a5a-u4-vocab-guide.json'
import u5 from '../../../v2-data/A5A/a5a-u5/a5a-u5-vocab-guide.json'
import u6 from '../../../v2-data/A5A/a5a-u6/a5a-u6-vocab-guide.json'

export const STATIC_VG_BY_ID: Record<string, any> = {
  'A5A_a5a-u1_a5a-u1-vocab-guide': u1,
  'A5A_a5a-u2_a5a-u2-vocab-guide': u2,
  'A5A_a5a-u3_a5a-u3-vocab-guide': u3,
  'A5A_a5a-u4_a5a-u4-vocab-guide': u4,
  'A5A_a5a-u5_a5a-u5-vocab-guide': u5,
  'A5A_a5a-u6_a5a-u6-vocab-guide': u6,
}

export interface StaticTextbook {
  id: string
  title: string
  subtitle: string
  emoji: string
  units: Record<string, any[]>
}

export const STATIC_TEXTBOOKS: StaticTextbook[] = [
  {
    id: 'A5A',
    title: 'A5A',
    subtitle: 'Grade 5 Semester 1 (沪教版新教材五年级上)',
    emoji: '📘',
    units: {
      'Unit 1': [{ id: 'A5A_a5a-u1_a5a-u1-vocab-guide', title: "What's on your plate?", type: 'vocab-guide', unit: 'a5a-u1', textbook: 'A5A', total: u1.unit_vocabulary.length, content: u1 }],
      'Unit 2': [{ id: 'A5A_a5a-u2_a5a-u2-vocab-guide', title: 'Make a difference!', type: 'vocab-guide', unit: 'a5a-u2', textbook: 'A5A', total: u2.unit_vocabulary.length, content: u2 }],
      'Unit 3': [{ id: 'A5A_a5a-u3_a5a-u3-vocab-guide', title: 'What do we do at school?', type: 'vocab-guide', unit: 'a5a-u3', textbook: 'A5A', total: u3.unit_vocabulary.length, content: u3 }],
      'Unit 4': [{ id: 'A5A_a5a-u4_a5a-u4-vocab-guide', title: 'A day in the life', type: 'vocab-guide', unit: 'a5a-u4', textbook: 'A5A', total: u4.unit_vocabulary.length, content: u4 }],
      'Unit 5': [{ id: 'A5A_a5a-u5_a5a-u5-vocab-guide', title: 'Have a great trip!', type: 'vocab-guide', unit: 'a5a-u5', textbook: 'A5A', total: u5.unit_vocabulary.length, content: u5 }],
      'Unit 6': [{ id: 'A5A_a5a-u6_a5a-u6-vocab-guide', title: 'Enjoy the festivals', type: 'vocab-guide', unit: 'a5a-u6', textbook: 'A5A', total: u6.unit_vocabulary.length, content: u6 }],
    },
  },
]
