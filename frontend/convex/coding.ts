import { v } from 'convex/values';

import { internalMutation, mutation, query } from './_generated/server';

export const CODING_TIME_LIMIT_SECONDS = 1800;

interface TestCaseSpec {
  input: string;
  expectedOutput: string;
}

interface StarterCodeSpec {
  javascript: string;
  python: string;
  java: string;
}

interface QuestionSeed {
  title: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  functionHint: string;
  description: string;
  sampleTests: TestCaseSpec[];
  hiddenTests: TestCaseSpec[];
  starterCode: StarterCodeSpec;
}

const QUESTIONS: QuestionSeed[] = [
  {
    title: 'Two Sum',
    difficulty: 'Easy',
    functionHint: 'twoSum(nums, target)',
    description: `Given an array of integers \`nums\` and an integer \`target\`, return indices of the two numbers such that they add up to \`target\`.

You may assume that each input has **exactly one solution**, and you may not use the same element twice.

### Input Format
- **Line 1:** Comma-separated integers \`nums\` (e.g. \`2,7,11,15\`)
- **Line 2:** Target integer \`target\` (e.g. \`9\`)

### Output Format
- Comma-separated indices of the two numbers (e.g. \`0,1\`)

### Example
**Input:**
\`\`\`
2,7,11,15
9
\`\`\`
**Output:**
\`\`\`
0,1
\`\`\`
**Explanation:** \`nums[0] + nums[1] = 2 + 7 = 9\`.`,
    sampleTests: [
      { input: '2,7,11,15\n9', expectedOutput: '0,1' },
      { input: '3,2,4\n6', expectedOutput: '1,2' },
    ],
    hiddenTests: [
      { input: '3,3\n6', expectedOutput: '0,1' },
      { input: '-1,-2,-3,-4,-5\n-8', expectedOutput: '2,4' },
      { input: '0,4,3,0\n0', expectedOutput: '0,3' },
      { input: '1,5,9,13,2\n11', expectedOutput: '2,4' },
      { input: '10,20,30,40,50\n90', expectedOutput: '3,4' },
    ],
    starterCode: {
      javascript: `/**
 * Problem: Two Sum
 *
 * Given an array of integers nums and an integer target, return indices of the two numbers such that they add up to target.
 * You may assume that each input would have exactly one solution, and you may not use the same element twice.
 *
 * Input is provided via stdin:
 * - The first line is a comma-separated string of numbers (e.g., "2,7,11,15").
 * - The second line is the target number (e.g., "9").
 *
 * Output the result as a comma-separated string of indices (e.g., "0,1").
 */

function twoSum(nums, target) {
  // TODO: Implement your solution here
  return [];
}

function solve() {
  const fs = require('fs');
  const lines = fs.readFileSync(0, 'utf-8').trim().split(/\\r?\\n/);
  if (lines.length < 2) return;

  const nums = lines[0].split(',').map(Number);
  const target = Number(lines[1]);
  const result = twoSum(nums, target);
  console.log(result.join(','));
}

solve();
`,
      python: `"""
Problem: Two Sum

Given an array of integers nums and an integer target, return indices of the two numbers such that they add up to target.
Input via stdin:
- Line 1: comma-separated integers (e.g., "2,7,11,15")
- Line 2: target integer (e.g., "9")
Output: comma-separated indices (e.g., "0,1")
"""
import sys


def two_sum(nums, target):
    # TODO: Implement your solution here
    return []


def solve():
    lines = sys.stdin.read().strip().splitlines()
    if len(lines) < 2:
        return

    nums = list(map(int, lines[0].split(',')))
    target = int(lines[1])
    result = two_sum(nums, target)
    print(','.join(map(str, result)))


if __name__ == "__main__":
    solve()
`,
      java: `import java.util.Arrays;
import java.util.Scanner;
import java.util.stream.Collectors;

public class Main {
    public static int[] twoSum(int[] nums, int target) {
        // TODO: Implement your solution here
        return new int[] {};
    }

    public static void main(String[] args) {
        Scanner scanner = new Scanner(System.in);
        if (!scanner.hasNextLine()) return;
        String numsLine = scanner.nextLine().trim();
        if (!scanner.hasNextLine()) return;
        String targetLine = scanner.nextLine().trim();
        scanner.close();

        int[] nums = Arrays.stream(numsLine.split(","))
                           .mapToInt(Integer::parseInt)
                           .toArray();
        int target = Integer.parseInt(targetLine);

        int[] result = twoSum(nums, target);
        System.out.println(Arrays.stream(result)
                                 .mapToObj(String::valueOf)
                                 .collect(Collectors.joining(",")));
    }
}
`,
    },
  },
  {
    title: 'Valid Parentheses',
    difficulty: 'Easy',
    functionHint: 'isValid(s)',
    description: `Given a string \`s\` containing only the characters \`'('\`, \`')'\`, \`'{'\`, \`'}'\`, \`'['\`, and \`']'\`, determine if the input string is valid.

An input string is valid if:
1. Open brackets are closed by the same type of brackets.
2. Open brackets are closed in the correct order.
3. Every close bracket has a corresponding open bracket of the same type.

### Input Format
- **Line 1:** A string \`s\` of bracket characters (e.g. \`()[]{}\`)

### Output Format
- \`true\` if \`s\` is valid, otherwise \`false\`

### Example
**Input:**
\`\`\`
()[]{}
\`\`\`
**Output:**
\`\`\`
true
\`\`\``,
    sampleTests: [
      { input: '()', expectedOutput: 'true' },
      { input: '(]', expectedOutput: 'false' },
    ],
    hiddenTests: [
      { input: '()[]{}', expectedOutput: 'true' },
      { input: '([)]', expectedOutput: 'false' },
      { input: '{[]}', expectedOutput: 'true' },
      { input: '(((', expectedOutput: 'false' },
      { input: '){', expectedOutput: 'false' },
      { input: '[({(())}[()])]', expectedOutput: 'true' },
    ],
    starterCode: {
      javascript: `/**
 * Problem: Valid Parentheses
 *
 * Given a string s containing only '(', ')', '{', '}', '[' and ']',
 * determine if the input string is valid.
 *
 * Input is provided via stdin:
 * - A single line containing the bracket string s (e.g., "()[]{}").
 *
 * Output "true" if valid, or "false" otherwise.
 */

function isValid(s) {
  // TODO: Implement your solution here
  return false;
}

function solve() {
  const fs = require('fs');
  const s = fs.readFileSync(0, 'utf-8').trim();
  if (!s) return;

  const result = isValid(s);
  console.log(result ? 'true' : 'false');
}

solve();
`,
      python: `"""
Problem: Valid Parentheses

Given a string s containing only '(', ')', '{', '}', '[' and ']',
determine if the input string is valid.
Input via stdin:
- Line 1: bracket string s (e.g., "()[]{}")
Output: "true" or "false"
"""
import sys


def is_valid(s):
    # TODO: Implement your solution here
    return False


def solve():
    s = sys.stdin.read().strip()
    if not s:
        return

    result = is_valid(s)
    print("true" if result else "false")


if __name__ == "__main__":
    solve()
`,
      java: `import java.util.Scanner;

public class Main {
    public static boolean isValid(String s) {
        // TODO: Implement your solution here
        return false;
    }

    public static void main(String[] args) {
        Scanner scanner = new Scanner(System.in);
        if (!scanner.hasNextLine()) return;
        String s = scanner.nextLine().trim();
        scanner.close();

        boolean result = isValid(s);
        System.out.println(result ? "true" : "false");
    }
}
`,
    },
  },
  {
    title: 'Reverse Words in a String',
    difficulty: 'Medium',
    functionHint: 'reverseWords(s)',
    description: `Given an input string \`s\`, reverse the order of the words.

A **word** is defined as a sequence of non-space characters. The words in \`s\` are separated by one or more spaces.

Return a string of the words in reverse order concatenated by a **single space**, with no leading or trailing spaces.

### Input Format
- **Line 1:** A string \`s\` containing words and spaces (e.g. \`  hello world  \`)

### Output Format
- The words in reverse order separated by single spaces (e.g. \`world hello\`)

### Example
**Input:**
\`\`\`
  hello world  
\`\`\`
**Output:**
\`\`\`
world hello
\`\`\``,
    sampleTests: [
      { input: 'the sky is blue', expectedOutput: 'blue is sky the' },
      { input: '  hello world  ', expectedOutput: 'world hello' },
    ],
    hiddenTests: [
      { input: 'a good   example', expectedOutput: 'example good a' },
      { input: 'single', expectedOutput: 'single' },
      { input: '   one   two   three   ', expectedOutput: 'three two one' },
      {
        input: 'coding interview prep',
        expectedOutput: 'prep interview coding',
      },
      { input: '1 2 3 4 5', expectedOutput: '5 4 3 2 1' },
    ],
    starterCode: {
      javascript: `/**
 * Problem: Reverse Words in a String
 *
 * Given an input string s, reverse the order of the words.
 * Return a string of the words in reverse order concatenated by a single space,
 * with no leading or trailing spaces.
 *
 * Input is provided via stdin:
 * - A single line containing the string s (e.g., "  hello world  ").
 *
 * Output the reversed words separated by single spaces (e.g., "world hello").
 */

function reverseWords(s) {
  // TODO: Implement your solution here
  return '';
}

function solve() {
  const fs = require('fs');
  const lines = fs.readFileSync(0, 'utf-8').split(/\\r?\\n/);
  if (lines.length === 0 || lines[0] === undefined) return;

  const s = lines[0];
  console.log(reverseWords(s));
}

solve();
`,
      python: `"""
Problem: Reverse Words in a String

Given an input string s, reverse the order of the words.
Input via stdin:
- Line 1: string s containing words and spaces (e.g., "  hello world  ")
Output: reversed words separated by single spaces (e.g., "world hello")
"""
import sys


def reverse_words(s):
    # TODO: Implement your solution here
    return ""


def solve():
    lines = sys.stdin.read().splitlines()
    if not lines:
        return

    s = lines[0]
    print(reverse_words(s))


if __name__ == "__main__":
    solve()
`,
      java: `import java.util.Scanner;

public class Main {
    public static String reverseWords(String s) {
        // TODO: Implement your solution here
        return "";
    }

    public static void main(String[] args) {
        Scanner scanner = new Scanner(System.in);
        if (!scanner.hasNextLine()) return;
        String s = scanner.nextLine();
        scanner.close();

        System.out.println(reverseWords(s));
    }
}
`,
    },
  },
  {
    title: 'Maximum Subarray Sum',
    difficulty: 'Medium',
    functionHint: 'maxSubArray(nums)',
    description: `Given an integer array \`nums\`, find the contiguous subarray (containing at least one number) which has the largest sum and return its sum.

### Input Format
- **Line 1:** Comma-separated integers \`nums\` (e.g. \`-2,1,-3,4,-1,2,1,-5,4\`)

### Output Format
- A single integer representing the maximum subarray sum (e.g. \`6\`)

### Example
**Input:**
\`\`\`
-2,1,-3,4,-1,2,1,-5,4
\`\`\`
**Output:**
\`\`\`
6
\`\`\`
**Explanation:** The subarray \`4,-1,2,1\` has the largest sum \`6\`.`,
    sampleTests: [
      { input: '-2,1,-3,4,-1,2,1,-5,4', expectedOutput: '6' },
      { input: '5,4,-1,7,8', expectedOutput: '23' },
    ],
    hiddenTests: [
      { input: '1', expectedOutput: '1' },
      { input: '-1,-2,-3,-4', expectedOutput: '-1' },
      { input: '-5,4,-1,2,-6,5', expectedOutput: '5' },
      { input: '2,-1,2,3,4,-5', expectedOutput: '10' },
      { input: '0,-3,1,1', expectedOutput: '2' },
    ],
    starterCode: {
      javascript: `/**
 * Problem: Maximum Subarray Sum
 *
 * Given an integer array nums, find the contiguous subarray
 * (containing at least one number) which has the largest sum and return its sum.
 *
 * Input is provided via stdin:
 * - A single line of comma-separated integers (e.g., "-2,1,-3,4,-1,2,1,-5,4").
 *
 * Output the maximum subarray sum as a single integer (e.g., "6").
 */

function maxSubArray(nums) {
  // TODO: Implement your solution here
  return 0;
}

function solve() {
  const fs = require('fs');
  const line = fs.readFileSync(0, 'utf-8').trim();
  if (!line) return;

  const nums = line.split(',').map(Number);
  console.log(maxSubArray(nums));
}

solve();
`,
      python: `"""
Problem: Maximum Subarray Sum

Given an integer array nums, find the contiguous subarray
(containing at least one number) which has the largest sum and return its sum.
Input via stdin:
- Line 1: comma-separated integers (e.g., "-2,1,-3,4,-1,2,1,-5,4")
Output: single integer maximum subarray sum (e.g., "6")
"""
import sys


def max_sub_array(nums):
    # TODO: Implement your solution here
    return 0


def solve():
    line = sys.stdin.read().strip()
    if not line:
        return

    nums = list(map(int, line.split(',')))
    print(max_sub_array(nums))


if __name__ == "__main__":
    solve()
`,
      java: `import java.util.Arrays;
import java.util.Scanner;

public class Main {
    public static int maxSubArray(int[] nums) {
        // TODO: Implement your solution here
        return 0;
    }

    public static void main(String[] args) {
        Scanner scanner = new Scanner(System.in);
        if (!scanner.hasNextLine()) return;
        String line = scanner.nextLine().trim();
        scanner.close();

        int[] nums = Arrays.stream(line.split(","))
                           .mapToInt(Integer::parseInt)
                           .toArray();
        System.out.println(maxSubArray(nums));
    }
}
`,
    },
  },
  {
    title: 'Merge Overlapping Intervals',
    difficulty: 'Medium',
    functionHint: 'mergeIntervals(intervals)',
    description: `Given an array of \`intervals\` where \`intervals[i] = [start_i, end_i]\`, merge all overlapping intervals, and return an array of the non-overlapping intervals that cover all the intervals in the input, sorted by \`start_i\`.

Two intervals \`[a, b]\` and \`[c, d]\` with \`a <= c\` overlap if \`c <= b\`.

### Input Format
- **Line 1:** Semicolon-separated intervals, each formatted as \`start,end\` (e.g. \`1,3;2,6;8,10;15,18\`)

### Output Format
- Semicolon-separated merged intervals in sorted order, each formatted as \`start,end\` (e.g. \`1,6;8,10;15,18\`)

### Example
**Input:**
\`\`\`
1,3;2,6;8,10;15,18
\`\`\`
**Output:**
\`\`\`
1,6;8,10;15,18
\`\`\`
**Explanation:** Intervals \`[1,3]\` and \`[2,6]\` overlap and merge into \`[1,6]\`.`,
    sampleTests: [
      { input: '1,3;2,6;8,10;15,18', expectedOutput: '1,6;8,10;15,18' },
      { input: '1,4;4,5', expectedOutput: '1,5' },
    ],
    hiddenTests: [
      { input: '1,4;0,4', expectedOutput: '0,4' },
      { input: '1,4;2,3', expectedOutput: '1,4' },
      { input: '5,7;1,3;2,6;8,10', expectedOutput: '1,7;8,10' },
      { input: '1,2', expectedOutput: '1,2' },
      { input: '-5,-1;-3,2;3,4;4,6', expectedOutput: '-5,2;3,6' },
    ],
    starterCode: {
      javascript: `/**
 * Problem: Merge Overlapping Intervals
 *
 * Given an array of intervals [start, end], merge all overlapping intervals
 * and return the non-overlapping intervals sorted by start.
 *
 * Input is provided via stdin:
 * - A single line of semicolon-separated "start,end" pairs (e.g., "1,3;2,6;8,10;15,18").
 *
 * Output semicolon-separated merged "start,end" pairs (e.g., "1,6;8,10;15,18").
 */

function mergeIntervals(intervals) {
  // TODO: Implement your solution here
  return [];
}

function solve() {
  const fs = require('fs');
  const line = fs.readFileSync(0, 'utf-8').trim();
  if (!line) return;

  const intervals = line.split(';').map(pair => pair.split(',').map(Number));
  const result = mergeIntervals(intervals);
  console.log(result.map(interval => interval.join(',')).join(';'));
}

solve();
`,
      python: `"""
Problem: Merge Overlapping Intervals

Given an array of intervals [start, end], merge all overlapping intervals
and return the non-overlapping intervals sorted by start.
Input via stdin:
- Line 1: semicolon-separated "start,end" pairs (e.g., "1,3;2,6;8,10;15,18")
Output: semicolon-separated merged "start,end" pairs (e.g., "1,6;8,10;15,18")
"""
import sys


def merge_intervals(intervals):
    # TODO: Implement your solution here
    return []


def solve():
    line = sys.stdin.read().strip()
    if not line:
        return

    intervals = [list(map(int, pair.split(','))) for pair in line.split(';')]
    result = merge_intervals(intervals)
    print(';'.join(f"{interval[0]},{interval[1]}" for interval in result))


if __name__ == "__main__":
    solve()
`,
      java: `import java.util.Scanner;

public class Main {
    public static int[][] mergeIntervals(int[][] intervals) {
        // TODO: Implement your solution here
        return new int[][] {};
    }

    public static void main(String[] args) {
        Scanner scanner = new Scanner(System.in);
        if (!scanner.hasNextLine()) return;
        String line = scanner.nextLine().trim();
        scanner.close();

        String[] parts = line.split(";");
        int[][] intervals = new int[parts.length][2];
        for (int i = 0; i < parts.length; i++) {
            String[] nums = parts[i].split(",");
            intervals[i][0] = Integer.parseInt(nums[0].trim());
            intervals[i][1] = Integer.parseInt(nums[1].trim());
        }

        int[][] result = mergeIntervals(intervals);
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < result.length; i++) {
            if (i > 0) sb.append(";");
            sb.append(result[i][0]).append(",").append(result[i][1]);
        }
        System.out.println(sb.toString());
    }
}
`,
    },
  },
];

const sampleTestValidator = v.object({
  input: v.string(),
  expectedOutput: v.string(),
});

const starterCodeValidator = v.object({
  javascript: v.string(),
  python: v.string(),
  java: v.string(),
});

const codingQuestionValidator = v.object({
  _id: v.id('questions'),
  title: v.string(),
  description: v.string(),
  difficulty: v.string(),
  sampleTests: v.array(sampleTestValidator),
  starterCode: starterCodeValidator,
});

export const seedQuestions = internalMutation({
  args: {},
  returns: v.object({
    inserted: v.number(),
    updated: v.number(),
    total: v.number(),
  }),
  handler: async ctx => {
    let inserted = 0;
    let updated = 0;

    for (const q of QUESTIONS) {
      const existing = await ctx.db
        .query('questions')
        .withIndex('by_title', idx => idx.eq('title', q.title))
        .first();

      const doc = {
        title: q.title,
        description: q.description,
        difficulty: q.difficulty,
        sampleTests: JSON.stringify(q.sampleTests),
        hiddenTests: JSON.stringify(q.hiddenTests),
        starterCode: JSON.stringify(q.starterCode),
        functionHint: q.functionHint,
      };

      if (existing) {
        await ctx.db.patch(existing._id, doc);
        updated++;
      } else {
        await ctx.db.insert('questions', doc);
        inserted++;
      }
    }

    return {
      inserted,
      updated,
      total: QUESTIONS.length,
    };
  },
});

export const startCodingSession = mutation({
  args: {
    candidateId: v.id('candidates'),
  },
  returns: v.object({
    startedAt: v.number(),
    questionId: v.id('questions'),
    timeLimitSeconds: v.number(),
    serverNow: v.number(),
  }),
  handler: async (ctx, args) => {
    const candidate = await ctx.db.get(args.candidateId);
    if (!candidate) {
      throw new Error(`Candidate not found: ${args.candidateId}`);
    }

    const serverNow = Date.now();
    let questionId = candidate.codingQuestionId;
    let startedAt = candidate.codingStartedAt;
    const patch: {
      codingQuestionId?: typeof questionId;
      codingStartedAt?: number;
    } = {};

    if (!questionId) {
      const questions = await ctx.db.query('questions').collect();
      if (questions.length === 0) {
        throw new Error(
          'No coding questions available. Seed the question bank first.'
        );
      }
      const randomIndex = Math.floor(Math.random() * questions.length);
      questionId = questions[randomIndex]._id;
      patch.codingQuestionId = questionId;
    }

    if (startedAt === undefined) {
      startedAt = serverNow;
      patch.codingStartedAt = startedAt;
    }

    if (
      patch.codingQuestionId !== undefined ||
      patch.codingStartedAt !== undefined
    ) {
      await ctx.db.patch(args.candidateId, patch);
    }

    return {
      startedAt,
      questionId,
      timeLimitSeconds: CODING_TIME_LIMIT_SECONDS,
      serverNow,
    };
  },
});

// Demo: called when the candidate presses Start, so a retake gets a new
// question and a full clock instead of resuming an expired session.
export const restartCodingSession = mutation({
  args: { candidateId: v.id('candidates') },
  returns: v.null(),
  handler: async (ctx, { candidateId }) => {
    const candidate = await ctx.db.get(candidateId);
    if (!candidate) throw new Error(`Candidate not found: ${candidateId}`);
    await ctx.db.patch(candidateId, {
      codingQuestionId: undefined,
      codingStartedAt: undefined,
    });
    return null;
  },
});

export const getCodingQuestion = query({
  args: {
    candidateId: v.id('candidates'),
  },
  returns: v.union(codingQuestionValidator, v.null()),
  handler: async (ctx, args) => {
    const candidate = await ctx.db.get(args.candidateId);
    if (!candidate || !candidate.codingQuestionId) {
      return null;
    }

    const question = await ctx.db.get(candidate.codingQuestionId);
    if (!question) {
      return null;
    }

    const sampleTests = JSON.parse(question.sampleTests) as TestCaseSpec[];
    const starterCode = question.starterCode
      ? (JSON.parse(question.starterCode) as StarterCodeSpec)
      : { javascript: '', python: '', java: '' };

    return {
      _id: question._id,
      title: question.title,
      description: question.description,
      difficulty: question.difficulty,
      sampleTests,
      starterCode,
    };
  },
});
